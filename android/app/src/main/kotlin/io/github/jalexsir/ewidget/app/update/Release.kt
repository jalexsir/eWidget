package io.github.jalexsir.ewidget.app.update

import kotlinx.serialization.Serializable

@Serializable
data class Release(val version: String, val code: Int, val url: String)

/** specs/005-android-app/data-model.md, UpdateState. */
@Serializable
data class UpdateState(val checkedAt: Long = 0, val latest: Release? = null, val notifiedVersion: String? = null)
