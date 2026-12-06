package com.harborpine.dil.controller

/**
 * Base routes for every controller. Each point of sale is versioned in its URL path
 * (`/api/{channel}/v{n}`), so a breaking change ships as a new version next to the old one
 * while existing clients (an app build in the wild, a register on last month's software) keep working.
 */
object ApiRoutes {
    const val WEB_V1 = "/api/web/v1"
    const val MOBILE_V1 = "/api/mobile/v1"
    const val INSTORE_V1 = "/api/instore/v1"
}
