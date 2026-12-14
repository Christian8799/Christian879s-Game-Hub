import de.gamehub.lan.GameServer
import java.io.File

/** Startet denselben Server wie die App, nur auf einer normalen JVM (zum Testen am PC). */
fun main(args: Array<String>) {
    val port = args.getOrNull(0)?.toInt() ?: 8080
    val root = File(args.getOrNull(1) ?: "app/src/main/assets")
    val server = GameServer(port, { p -> File(root, p).takeIf { it.isFile }?.inputStream() })
    server.start(120000, false)
    println("READY $port")
    Thread.sleep(Long.MAX_VALUE)
}
