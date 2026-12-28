package io.github.jalexsir.ewidget.app.background

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import io.github.jalexsir.ewidget.app.app
import java.util.concurrent.TimeUnit

/** Перевірка графіка й тривоги раз на 15 хвилин: частіше Android не дозволяє. */
class RefreshWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {

    override suspend fun doWork(): Result {
        val app = applicationContext.app
        if (app.settings.get().place != null) app.refresher.refresh()
        app.updates.check()
        return Result.success()
    }

    companion object {
        fun schedule(context: Context) {
            val network = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
            WorkManager.getInstance(context).apply {
                enqueueUniquePeriodicWork(
                    "refresh", ExistingPeriodicWorkPolicy.KEEP,
                    PeriodicWorkRequestBuilder<RefreshWorker>(15, TimeUnit.MINUTES).setConstraints(network).build(),
                )
                enqueueUniquePeriodicWork(
                    "redraw", ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<RedrawWorker>(15, TimeUnit.MINUTES).build(),
                )
            }
        }
    }
}

/** Без мережі даних немає, але відлік до зміни на віджеті має йти. */
class RedrawWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result {
        applicationContext.app.refresher.wake()
        return Result.success()
    }
}
