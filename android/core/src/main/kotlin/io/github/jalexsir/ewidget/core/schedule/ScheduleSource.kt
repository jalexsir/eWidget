package io.github.jalexsir.ewidget.core.schedule

import io.github.jalexsir.ewidget.core.net.Http
import io.github.jalexsir.ewidget.core.place.Place
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

interface ScheduleSource {
    /**
     * [saved] — адреса, визначена раніше. Кидає [java.io.IOException], коли даних немає,
     * і [io.github.jalexsir.ewidget.core.place.AddressProblem], коли адресу має виправити користувач.
     */
    suspend fun fetch(http: Http, place: Place, date: String, now: Long, saved: AddressRef?): FreshSchedule
}

internal fun JsonObject.text(name: String): String? = (this[name] as? JsonPrimitive)?.contentOrNull

internal val JsonElement?.isMissing: Boolean get() = this == null || this is JsonNull
