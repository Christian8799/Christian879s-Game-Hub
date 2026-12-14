package de.gamehub.lan

import fi.iki.elonen.NanoHTTPD
import fi.iki.elonen.NanoWSD
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream

/**
 * Liefert die Web-App (Ordner "www" in den Assets) per HTTP aus und nimmt WebSocket-Verbindungen
 * unter /ws an. Hat keine Android-Abhängigkeit, damit sie auch auf einer normalen JVM läuft.
 *
 * @param assets liefert den Inhalt einer Datei, z. B. "www/index.html" (oder null)
 */
class GameServer(
    port: Int,
    private val assets: (String) -> InputStream?,
    val hub: RoomHub = RoomHub()
) : NanoWSD(port) {

    override fun openWebSocket(handshake: NanoHTTPD.IHTTPSession): NanoWSD.WebSocket = Socket(handshake)

    override fun serveHttp(session: NanoHTTPD.IHTTPSession): NanoHTTPD.Response {
        var path = session.uri.substringBefore('?')
        if (path.isEmpty() || path == "/") path = "/index.html"
        if (path.contains("..") || path.contains('\\')) return notFound()
        val stream = try {
            assets("www$path")
        } catch (e: Exception) {
            null
        } ?: return notFound()
        val bytes = stream.use { it.readBytes() }
        val resp = NanoHTTPD.newFixedLengthResponse(
            NanoHTTPD.Response.Status.OK,
            mimeFor(path),
            ByteArrayInputStream(bytes),
            bytes.size.toLong()
        )
        resp.addHeader("Cache-Control", "no-cache")
        return resp
    }

    private fun notFound(): NanoHTTPD.Response = NanoHTTPD.newFixedLengthResponse(
        NanoHTTPD.Response.Status.NOT_FOUND, "text/plain; charset=utf-8", "Nicht gefunden"
    )

    private fun mimeFor(path: String): String {
        val ext = path.substringAfterLast('.', "").lowercase()
        return when (ext) {
            "html" -> "text/html; charset=utf-8"
            "css" -> "text/css; charset=utf-8"
            "js", "mjs" -> "text/javascript; charset=utf-8"
            "json", "webmanifest" -> "application/json; charset=utf-8"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "ico" -> "image/x-icon"
            "woff2" -> "font/woff2"
            "txt" -> "text/plain; charset=utf-8"
            else -> "application/octet-stream"
        }
    }

    private class WsConn(private val ws: NanoWSD.WebSocket) : Conn {
        override fun send(text: String) {
            synchronized(this) {
                try {
                    ws.send(text)
                } catch (e: IOException) {
                    // wird über onClose/onException aufgeräumt
                }
            }
        }

        override fun close() {
            try {
                ws.close(NanoWSD.WebSocketFrame.CloseCode.NormalClosure, "ersetzt", false)
            } catch (e: IOException) {
                // egal
            }
        }
    }

    private inner class Socket(handshake: NanoHTTPD.IHTTPSession) : NanoWSD.WebSocket(handshake) {
        private val session = hub.newSession(WsConn(this))

        override fun onOpen() {}

        override fun onClose(code: NanoWSD.WebSocketFrame.CloseCode?, reason: String?, initiatedByRemote: Boolean) {
            hub.onClose(session)
        }

        override fun onMessage(message: NanoWSD.WebSocketFrame) {
            hub.onMessage(session, message.textPayload)
        }

        override fun onPong(pong: NanoWSD.WebSocketFrame?) {}

        override fun onException(exception: IOException?) {
            hub.onClose(session)
        }
    }
}
