package com.harborpine.dil

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication
import java.util.TimeZone

/**
 * EcommerceDIL - Data Integration Layer for Harbor & Pine Co.
 * One API in front of the Postgres database, with a controller per point of sale:
 *   /api/web/...        WebController      -> EcommerceWebApp (Next.js storefront)
 *   /api/mobile/v1/...  MobileController   -> iOS / Android shopping app
 *   /api/instore/...    InStoreController  -> registers in physical stores
 */
@SpringBootApplication
class EcommerceDilApplication

fun main(args: Array<String>) {
    // Run in UTC everywhere (the JDBC driver passes the JVM zone to Postgres), so interval math
    // like `now() - 60 days` never shifts across a daylight-saving change. Store-local days use
    // each store's own time zone explicitly.
    TimeZone.setDefault(TimeZone.getTimeZone("UTC"))
    runApplication<EcommerceDilApplication>(*args)
}
