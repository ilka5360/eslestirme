package tr.satranc.kamera

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log

/**
 * Hamle takibi surerken acik kalan on plan servisi: telefonun ekrani kapaninca kamera, tanima,
 * bilgisayardaki sayfa ve Lichess gonderimi durmaz. Isi MainActivity yapar; bu servis yalniz
 * Android'in uygulamayi, islemciyi ve Wi-Fi'yi uyutmasini onler.
 */
class TakipServisi : Service() {
    private var uyanik: PowerManager.WakeLock? = null
    private var wifi: WifiManager.WifiLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        try {
            if (Build.VERSION.SDK_INT >= 30) startForeground(1, bildirim(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA)
            else startForeground(1, bildirim())
        } catch (e: Exception) {
            Log.w("SatrancKamera", "On plan servisi baslamadi", e)   // ekran acikken yine calisir
        }
        uyanik = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "satranc:takip").apply { setReferenceCounted(false); acquire() }
        @Suppress("DEPRECATION")
        wifi = (applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager)
            .createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "satranc:takip").apply { setReferenceCounted(false); acquire() }
    }

    // Takip MainActivity'de yasar: uygulama kapandiysa servisi tek basina yeniden acmanin anlami yok
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_NOT_STICKY

    override fun onDestroy() {
        uyanik?.release()
        wifi?.release()
        super.onDestroy()
    }

    private fun bildirim(): Notification {
        // Ana ekrandaki simge gibi acar: ikinci bir pencere degil, suren mac one gelir
        val niyet = packageManager.getLaunchIntentForPackage(packageName)!!
        val ac = PendingIntent.getActivity(this, 0, niyet,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        @Suppress("DEPRECATION")
        val b = if (Build.VERSION.SDK_INT >= 26) {
            getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel("takip", "Hamle takibi", NotificationManager.IMPORTANCE_LOW))
            Notification.Builder(this, "takip")
        } else Notification.Builder(this)
        return b.setSmallIcon(android.R.drawable.ic_menu_camera)
            .setContentTitle("Hamle takibi sürüyor")
            .setContentText("Ekran kapalıyken de devam eder.")
            .setContentIntent(ac).setOngoing(true).build()
    }
}
