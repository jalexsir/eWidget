package io.github.jalexsir.ewidget.core.alert

import io.github.jalexsir.ewidget.core.time.MINUTE
import kotlinx.serialization.Serializable

/** Останній відомий стан тривоги міста. Для NONE [since] — коли тривоги вперше не стало. */
@Serializable
data class AlertState(
    val city: String,
    val level: AlertLevel,
    val since: Long,
    val checkedAt: Long,
    val lastFailureAt: Long? = null,
    /** `city:level:since` останнього показаного сповіщення. */
    val notified: String? = null,
    /** [checkedAt] останнього стану, який надіслав сервер. */
    val pushedAt: Long? = null,
) {
    val key: String get() = "$city:${level.code}:$since"
}

/** Стан від сервера ([pushed]) або з власної перевірки телефона. */
data class AlertUpdate(val city: String, val level: AlertLevel, val since: Long, val checkedAt: Long, val pushed: Boolean = false)

enum class AlertNotice { STARTED, LEVEL_CHANGED, CLEARED }

data class AlertDecision(val state: AlertState, val notice: AlertNotice?)

/** Що показувати. [unconfirmed] — стан застарів, тож самої тривоги вже не показуємо. */
data class ShownAlert(
    val level: AlertLevel,
    val announcedAt: Long?,
    val checkedAt: Long?,
    val stale: Boolean = false,
    val unconfirmed: Boolean = false,
)

/** specs/005-android-app/data-model.md, AlertState. */
object AlertRules {
    private const val CLOCK_SKEW = 5 * MINUTE
    private const val FRESH = 3 * MINUTE
    const val EXPIRES = 30 * MINUTE
    private const val PUSH_TRUST = 10 * MINUTE
    /** Дзеркало може відставати від сервера, який дізнається про зміну з події. */
    private const val PUSH_HOLD = MINUTE
    private const val LATE_NOTICE = 30 * MINUTE

    fun ownUpdate(saved: AlertState?, city: String, parsed: ParsedAlert, checkedAt: Long): AlertUpdate {
        val same = saved?.takeIf { it.city == city && it.level == parsed.level }?.since
        return AlertUpdate(city, parsed.level, parsed.announcedAt ?: same ?: checkedAt, checkedAt)
    }

    /** Повідомлення про тривогу, що йшло задовго, спершу підтверджує власна перевірка. */
    fun needsConfirmation(update: AlertUpdate, now: Long): Boolean =
        update.pushed && update.level != AlertLevel.NONE && now - update.checkedAt > PUSH_TRUST

    /** Новий стан або null, якщо повідомлення треба відкинути. */
    fun accept(saved: AlertState?, received: AlertUpdate, city: String, now: Long): AlertDecision? {
        if (received.city != city || received.checkedAt > now + CLOCK_SKEW) return null
        val previous = saved?.takeIf { it.city == city }
        if (previous != null && received.checkedAt <= previous.checkedAt) return null
        val update = if (isHeld(previous, received)) {
            val later = received.level != AlertLevel.NONE && received.since > previous!!.pushedAt!!
            if (received.level == previous!!.level) received.copy(since = previous.since) else if (later) received else return null
        } else received
        val notice = noticeFor(previous, update)?.takeUnless { isLate(it, update, now) }
        val state = AlertState(city, update.level, update.since, update.checkedAt, notified = previous?.notified, pushedAt = if (update.pushed) update.checkedAt else previous?.pushedAt)
        return AlertDecision(state, notice)
    }

    /** Власна перевірка невдовзі після повідомлення сервера: її знімок може бути ще без тієї зміни. */
    private fun isHeld(previous: AlertState?, update: AlertUpdate): Boolean =
        !update.pushed && previous?.pushedAt != null && update.checkedAt < previous.pushedAt + PUSH_HOLD

    private fun noticeFor(previous: AlertState?, update: AlertUpdate): AlertNotice? {
        val before = previous?.level ?: AlertLevel.NONE
        val notified = previous?.notified?.let { ":${AlertLevel.NONE.code}:" !in it } == true
        return when {
            update.level == AlertLevel.NONE -> AlertNotice.CLEARED.takeIf { before != AlertLevel.NONE && notified }
            before == AlertLevel.NONE -> AlertNotice.STARTED
            before != update.level -> AlertNotice.LEVEL_CHANGED
            // Відбій між двома тривогами телефон пропустив. Час знімка може трохи відставати від часу оголошення.
            update.since > maxOf(previous!!.checkedAt, previous.since) -> AlertNotice.STARTED
            else -> null
        }
    }

    private fun isLate(notice: AlertNotice, update: AlertUpdate, now: Long): Boolean =
        notice != AlertNotice.CLEARED && (needsConfirmation(update, now) || !update.pushed && now - update.since > LATE_NOTICE)

    fun failed(saved: AlertState?, now: Long): AlertState? = saved?.copy(lastFailureAt = now)

    /** Відкритий застосунок перевіряє щохвилини, тому після збою прибирає тривогу раніше за віджет. */
    fun shown(state: AlertState?, now: Long, inApp: Boolean): ShownAlert? {
        if (state == null || state.level == AlertLevel.NONE) return null
        val age = now - state.checkedAt
        val failed = state.lastFailureAt != null && age > FRESH
        val shown = ShownAlert(state.level, state.since, state.checkedAt, stale = failed)
        return when {
            age > EXPIRES -> if (inApp) null else shown.copy(unconfirmed = true)
            inApp && failed -> null
            else -> shown
        }
    }
}
