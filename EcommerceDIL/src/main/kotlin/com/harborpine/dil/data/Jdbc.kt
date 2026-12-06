package com.harborpine.dil.data

import org.springframework.jdbc.core.simple.JdbcClient

// Small helpers over Spring's JdbcClient. Rows map onto Kotlin data classes by constructor,
// with snake_case columns matched to camelCase properties.

inline fun <reified T : Any> JdbcClient.list(sql: String, params: Map<String, Any?> = emptyMap()): List<T> =
    sql(sql).params(params).query(T::class.javaObjectType).list().filterNotNull()

inline fun <reified T : Any> JdbcClient.one(sql: String, params: Map<String, Any?> = emptyMap()): T? =
    sql(sql).params(params).query(T::class.javaObjectType).optional().orElse(null)

fun JdbcClient.exec(sql: String, params: Map<String, Any?> = emptyMap()): Int =
    sql(sql).params(params).update()

/** Postgres rejects `IN ()`, so an empty id list becomes a list that matches nothing. */
fun <T> List<T>.orNoMatch(sentinel: T): List<T> = ifEmpty { listOf(sentinel) }
