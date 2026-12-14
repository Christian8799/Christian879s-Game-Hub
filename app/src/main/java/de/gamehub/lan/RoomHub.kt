package de.gamehub.lan

import org.json.JSONArray
import org.json.JSONObject
import java.security.SecureRandom
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/** Eine offene Verbindung (WebSocket) zu einem Browser. */
interface Conn {
    fun send(text: String)
    fun close()
}

/** Zustand einer einzelnen Verbindung. */
class Session(val conn: Conn) {
    var room: Room? = null
    var member: Member? = null
    var closed = false
}

class Member(val id: String, val token: String, var name: String) {
    var conn: Conn? = null
    var grace: ScheduledFuture<*>? = null
}

class Room(val code: String) {
    var hostId: String = ""
    val members = LinkedHashMap<String, Member>()
    var meta: JSONObject = JSONObject()
    var nextId = 1
}

/**
 * Der Server ist bewusst "dumm": Er verwaltet nur Lobbys (Räume) und leitet Nachrichten weiter.
 * Die komplette Spiellogik (inkl. Bots) läuft im Browser des Hosts.
 *
 * Protokoll (JSON, Feld "t" = Typ):
 *   Client -> Server: ping, list, create, join, rejoin, relay, meta, kick, leave
 *   Server -> Client: pong, rooms, created, joined, peer_join, peer_leave, msg, kicked,
 *                     closed, host_offline, host_online, error
 */
class RoomHub(private val graceMs: Long = 90_000L) {
    private val lock = Any()
    private val rooms = HashMap<String, Room>()
    private val rnd = SecureRandom()
    private val timer: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor { r ->
        Thread(r, "hub-timer").apply { isDaemon = true }
    }

    companion object {
        private const val MAX_MSG = 262_144
        private const val MAX_MEMBERS = 32
        private const val CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"
    }

    fun newSession(conn: Conn): Session = Session(conn)

    fun shutdown() {
        timer.shutdownNow()
    }

    fun roomCount(): Int = synchronized(lock) { rooms.size }

    // ---------------------------------------------------------------- Eingang

    fun onMessage(sess: Session, text: String?) {
        if (text == null || text.length > MAX_MSG) return
        val msg = try {
            JSONObject(text)
        } catch (e: Exception) {
            return
        }
        synchronized(lock) {
            when (msg.optString("t")) {
                "ping" -> reply(sess, obj("t" to "pong"))
                "list" -> handleList(sess)
                "create" -> handleCreate(sess, msg)
                "join" -> handleJoin(sess, msg)
                "rejoin" -> handleRejoin(sess, msg)
                "relay" -> handleRelay(sess, msg)
                "meta" -> handleMeta(sess, msg)
                "kick" -> handleKick(sess, msg)
                "leave" -> detach(sess)
            }
        }
    }

    fun onClose(sess: Session) {
        synchronized(lock) {
            if (sess.closed) return
            sess.closed = true
            val room = sess.room ?: return
            val m = sess.member ?: return
            if (room.members[m.id] !== m || m.conn !== sess.conn) return
            m.conn = null
            if (m.id == room.hostId) {
                broadcast(room, obj("t" to "host_offline"), m.id)
            } else {
                sendTo(room.members[room.hostId], obj("t" to "peer_leave", "id" to m.id, "temp" to true))
            }
            m.grace = timer.schedule({
                synchronized(lock) { expire(room, m) }
            }, graceMs, TimeUnit.MILLISECONDS)
        }
    }

    // ---------------------------------------------------------------- Handler

    private fun handleList(sess: Session) {
        val arr = JSONArray()
        for (room in rooms.values) {
            if (!room.meta.optBoolean("open", true)) continue
            val online = room.members.values.count { it.conn != null }
            arr.put(obj("code" to room.code, "meta" to room.meta, "online" to online))
        }
        reply(sess, obj("t" to "rooms", "rooms" to arr))
    }

    private fun handleCreate(sess: Session, msg: JSONObject) {
        detach(sess)
        val room = Room(newCode())
        val m = addMember(room, cleanName(msg.optString("name")), sess)
        room.hostId = m.id
        msg.optJSONObject("meta")?.let { room.meta = it }
        rooms[room.code] = room
        reply(sess, joinInfo("created", room, m))
    }

    private fun handleJoin(sess: Session, msg: JSONObject) {
        val code = msg.optString("code").trim().uppercase()
        val room = rooms[code]
        if (room == null) {
            reply(sess, err("no_room", "Diese Lobby gibt es nicht (mehr)."))
            return
        }
        if (room.members.size >= MAX_MEMBERS) {
            reply(sess, err("full", "Die Lobby ist voll."))
            return
        }
        detach(sess)
        val m = addMember(room, cleanName(msg.optString("name")), sess)
        reply(sess, joinInfo("joined", room, m))
        sendTo(room.members[room.hostId], obj("t" to "peer_join", "id" to m.id, "name" to m.name))
    }

    private fun handleRejoin(sess: Session, msg: JSONObject) {
        val room = rooms[msg.optString("code").trim().uppercase()]
        if (room == null) {
            reply(sess, err("no_room", "Die Lobby wurde beendet."))
            return
        }
        val m = room.members[msg.optString("id")]
        if (m == null || m.token != msg.optString("token")) {
            reply(sess, err("no_member", "Du wurdest aus der Lobby entfernt."))
            return
        }
        if (sess.member != null && sess.member !== m) detach(sess)
        m.grace?.cancel(false)
        m.grace = null
        val old = m.conn
        m.conn = sess.conn
        sess.room = room
        sess.member = m
        if (old != null && old !== sess.conn) old.close()
        val info = joinInfo("joined", room, m)
        info.put("rejoin", true)
        reply(sess, info)
        if (m.id == room.hostId) {
            broadcast(room, obj("t" to "host_online"), m.id)
        } else {
            sendTo(room.members[room.hostId], obj("t" to "peer_join", "id" to m.id, "name" to m.name, "rejoin" to true))
        }
    }

    private fun handleRelay(sess: Session, msg: JSONObject) {
        val room = sess.room ?: return
        val from = sess.member ?: return
        if (room.members[from.id] !== from) return
        val data = msg.optJSONObject("data") ?: return
        val to = msg.optString("to")
        val out = obj("t" to "msg", "from" to from.id, "data" to data).toString()
        if (from.id == room.hostId) {
            if (to == "all") {
                for (other in room.members.values) {
                    if (other.id != from.id) other.conn?.let { safeSend(it, out) }
                }
            } else {
                room.members[to]?.conn?.let { safeSend(it, out) }
            }
        } else if (to == "host" || to == room.hostId) {
            room.members[room.hostId]?.conn?.let { safeSend(it, out) }
        }
    }

    private fun handleMeta(sess: Session, msg: JSONObject) {
        val room = sess.room ?: return
        val m = sess.member ?: return
        if (m.id != room.hostId) return
        room.meta = msg.optJSONObject("meta") ?: return
    }

    private fun handleKick(sess: Session, msg: JSONObject) {
        val room = sess.room ?: return
        val m = sess.member ?: return
        if (m.id != room.hostId) return
        val target = room.members[msg.optString("id")] ?: return
        if (target.id == room.hostId) return
        target.grace?.cancel(false)
        target.grace = null
        room.members.remove(target.id)
        target.conn?.let { safeSend(it, obj("t" to "kicked").toString()) }
    }

    // ---------------------------------------------------------------- Hilfen

    private fun addMember(room: Room, name: String, sess: Session): Member {
        val m = Member("p${room.nextId++}", newToken(), name)
        m.conn = sess.conn
        room.members[m.id] = m
        sess.room = room
        sess.member = m
        return m
    }

    /** Verlässt den aktuellen Raum (falls vorhanden). Verlässt der Host, wird der Raum geschlossen. */
    private fun detach(sess: Session) {
        val room = sess.room
        val m = sess.member
        sess.room = null
        sess.member = null
        if (room == null || m == null) return
        m.grace?.cancel(false)
        m.grace = null
        if (room.members[m.id] !== m) return
        if (m.id == room.hostId) {
            closeRoom(room, "host_left")
        } else {
            room.members.remove(m.id)
            sendTo(room.members[room.hostId], obj("t" to "peer_leave", "id" to m.id))
        }
    }

    private fun expire(room: Room, m: Member) {
        if (m.conn != null) return
        if (room.members[m.id] !== m) return
        if (m.id == room.hostId) {
            closeRoom(room, "host_gone")
        } else {
            room.members.remove(m.id)
            sendTo(room.members[room.hostId], obj("t" to "peer_leave", "id" to m.id))
        }
    }

    private fun closeRoom(room: Room, reason: String) {
        rooms.remove(room.code)
        val text = obj("t" to "closed", "reason" to reason).toString()
        for (mm in room.members.values) {
            mm.grace?.cancel(false)
            mm.conn?.let { safeSend(it, text) }
        }
        room.members.clear()
    }

    private fun joinInfo(type: String, room: Room, m: Member): JSONObject {
        val members = JSONArray()
        for (x in room.members.values) {
            members.put(obj("id" to x.id, "name" to x.name, "online" to (x.conn != null)))
        }
        return obj(
            "t" to type, "code" to room.code, "id" to m.id, "token" to m.token,
            "name" to m.name, "hostId" to room.hostId, "members" to members
        )
    }

    private fun newCode(): String {
        while (true) {
            val sb = StringBuilder()
            repeat(4) { sb.append(CODE_ALPHABET[rnd.nextInt(CODE_ALPHABET.length)]) }
            val code = sb.toString()
            if (!rooms.containsKey(code)) return code
        }
    }

    private fun newToken(): String {
        val b = ByteArray(8)
        rnd.nextBytes(b)
        return b.joinToString("") { "%02x".format(it) }
    }

    private fun cleanName(raw: String): String {
        val n = raw.trim().replace(Regex("\\s+"), " ").take(16)
        return if (n.isEmpty()) "Spieler" else n
    }

    private fun obj(vararg pairs: Pair<String, Any?>): JSONObject {
        val o = JSONObject()
        for ((k, v) in pairs) o.put(k, v)
        return o
    }

    private fun err(code: String, message: String): JSONObject =
        obj("t" to "error", "code" to code, "msg" to message)

    private fun reply(sess: Session, o: JSONObject) = safeSend(sess.conn, o.toString())

    private fun sendTo(m: Member?, o: JSONObject) {
        m?.conn?.let { safeSend(it, o.toString()) }
    }

    private fun broadcast(room: Room, o: JSONObject, exceptId: String) {
        val text = o.toString()
        for (m in room.members.values) {
            if (m.id != exceptId) m.conn?.let { safeSend(it, text) }
        }
    }

    private fun safeSend(c: Conn, text: String) {
        try {
            c.send(text)
        } catch (e: Exception) {
            // Verbindung ist weg - onClose räumt auf
        }
    }
}
