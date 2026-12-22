package tr.satranc.masalar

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
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.Process
import android.util.Log
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import java.util.concurrent.Executors

/**
 * Masalari izleyen ve Lichess'e gonderen Python programini calistirir (coklu_masa.py).
 * On plan servisi: ekran kapaninca ya da baska uygulamaya gecilince izleme ve gecikmeli yayin surer.
 */
class YayinServisi : Service() {
    private val ana = Handler(Looper.getMainLooper())
    private val isci = Executors.newSingleThreadExecutor()
    private var uyanik: PowerManager.WakeLock? = null
    private var wifi: WifiManager.WifiLock? = null
    private var sonUyari = ""

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        calisan = this
        val yonetici = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) {
            yonetici.createNotificationChannel(
                NotificationChannel(KANAL, "İzleme ve yayın", NotificationManager.IMPORTANCE_LOW))
            yonetici.createNotificationChannel(
                NotificationChannel(KANAL_UYARI, "Masa uyarıları", NotificationManager.IMPORTANCE_HIGH))
        }
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(1, bildirim("Başlatılıyor..."), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
            } else {
                startForeground(1, bildirim("Başlatılıyor..."))
            }
        } catch (e: Exception) {
            Log.w(ETIKET, "On plan servisi baslamadi", e)   // uygulama acikken yine calisir
        }
        uyanik = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "satranc:masalar").apply { setReferenceCounted(false); acquire() }
        @Suppress("DEPRECATION")
        wifi = (applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager)
            .createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "satranc:masalar").apply { setReferenceCounted(false); acquire() }
        isci.execute {
            try {
                if (!Python.isStarted()) Python.start(AndroidPlatform(applicationContext))
                val paket = packageManager.getPackageInfo(packageName, 0)
                @Suppress("DEPRECATION") val kod = paket.versionCode
                adres = Python.getInstance().getModule("masalar_kopru")
                    .callAttr("baslat", filesDir.absolutePath, kod, paket.versionName ?: "").toString()
                ana.post(durumGuncelle)
            } catch (e: Throwable) {
                Log.e(ETIKET, "Program baslamadi", e)
                hata = e.message ?: e.toString()
            }
        }
    }

    // Sistem servisi bellek icin durdurursa yeniden baslatir; yayindaki masalar masalar.json'dan devam eder
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY

    private val durumGuncelle = object : Runnable {
        override fun run() {
            isci.execute {
                try {
                    val kopru = Python.getInstance().getModule("masalar_kopru")
                    val metin = kopru.callAttr("bildirim_metni").toString()
                    val uyari = kopru.callAttr("uyarili").toString()
                    val yonetici = getSystemService(NotificationManager::class.java)
                    yonetici.notify(1, bildirim(metin))
                    if (uyari.isEmpty()) {
                        yonetici.cancel(2)
                    } else if (uyari != sonUyari && !MainActivity.gorunuyor) {
                        yonetici.notify(2, bildirim(metin, KANAL_UYARI))   // ekran kapaliyken sesli uyari
                    }
                    sonUyari = uyari
                } catch (e: Throwable) {
                    Log.w(ETIKET, "Bildirim guncellenemedi", e)
                }
            }
            ana.postDelayed(this, 5000)
        }
    }

    private fun bildirim(metin: String, kanal: String = KANAL): Notification {
        val ac = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        @Suppress("DEPRECATION")
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, kanal)
        else Notification.Builder(this).apply {
            if (kanal == KANAL_UYARI) setDefaults(Notification.DEFAULT_ALL).setPriority(Notification.PRIORITY_HIGH)
        }
        return b.setSmallIcon(R.drawable.bildirim).setContentTitle("Satranç Masaları").setContentText(metin)
            .setContentIntent(ac).setOngoing(kanal == KANAL).setOnlyAlertOnce(kanal == KANAL).build()
    }

    private fun bitir() {
        ana.removeCallbacksAndMessages(null)
        MainActivity.acik?.finishAndRemoveTask()
        getSystemService(NotificationManager::class.java).cancel(2)
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        ana.postDelayed({ Process.killProcess(Process.myPid()) }, 800)   // Python is parcaciklari da bitsin
    }

    override fun onDestroy() {
        uyanik?.release()
        wifi?.release()
        calisan = null
        super.onDestroy()
    }

    companion object {
        private const val ETIKET = "SatrancMasalari"
        private const val KANAL = "yayin"
        private const val KANAL_UYARI = "uyari"
        @Volatile var adres: String? = null
        @Volatile var hata: String? = null
        private var calisan: YayinServisi? = null

        /** Sayfadaki "Programi kapat" dugmesi (masalar_kopru.py cagirir). */
        @JvmStatic
        fun kapat() {
            Handler(Looper.getMainLooper()).postDelayed({ calisan?.bitir() }, 300)
        }
    }
}
