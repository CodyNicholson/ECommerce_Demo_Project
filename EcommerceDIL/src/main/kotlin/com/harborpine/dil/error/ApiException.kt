package com.harborpine.dil.error

import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler
import java.net.URI
import jakarta.servlet.http.HttpServletRequest

/** Thrown by the data/service layer for expected, client-facing failures. */
class ApiException(val status: HttpStatus, message: String) : RuntimeException(message) {
    companion object {
        fun notFound(message: String) = ApiException(HttpStatus.NOT_FOUND, message)
        fun badRequest(message: String) = ApiException(HttpStatus.BAD_REQUEST, message)
        fun conflict(message: String) = ApiException(HttpStatus.CONFLICT, message)
    }
}

/**
 * Turns exceptions into RFC 7807 problem details. Extending ResponseEntityExceptionHandler keeps
 * Spring's own problem-detail responses for malformed JSON, missing parameters, etc.
 */
@RestControllerAdvice
class ApiExceptionHandler : ResponseEntityExceptionHandler() {
    private val log = LoggerFactory.getLogger(javaClass)

    @ExceptionHandler(ApiException::class)
    fun handleApi(ex: ApiException, request: HttpServletRequest): ProblemDetail =
        ProblemDetail.forStatus(ex.status).apply {
            title = ex.message
            instance = URI.create(request.requestURI)
        }

    @ExceptionHandler(Exception::class)
    fun handleUnexpected(ex: Exception, request: HttpServletRequest): ProblemDetail {
        log.error("Unhandled error for {}", request.requestURI, ex)
        return ProblemDetail.forStatus(HttpStatus.INTERNAL_SERVER_ERROR).apply {
            title = "An unexpected error occurred."
            instance = URI.create(request.requestURI)
        }
    }
}
