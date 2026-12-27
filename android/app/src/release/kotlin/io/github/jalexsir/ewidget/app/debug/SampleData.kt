package io.github.jalexsir.ewidget.app.debug

import io.github.jalexsir.ewidget.core.net.Http

/** Пробні дані є лише в налагоджувальній збірці. */
object SampleData {
    val modes = emptyList<String>()
    var mode = 0

    fun wrap(http: Http): Http = http
}
