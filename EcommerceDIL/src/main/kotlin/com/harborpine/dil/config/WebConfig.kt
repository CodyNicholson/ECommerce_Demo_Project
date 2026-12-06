package com.harborpine.dil.config

import io.swagger.v3.oas.models.OpenAPI
import io.swagger.v3.oas.models.info.Info
import io.swagger.v3.oas.models.tags.Tag
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.web.servlet.config.annotation.CorsRegistry
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

@Configuration
class WebConfig(@Value("\${app.cors.allowed-origins}") private val allowedOrigins: Array<String>) : WebMvcConfigurer {

    override fun addCorsMappings(registry: CorsRegistry) {
        registry.addMapping("/api/**").allowedOrigins(*allowedOrigins).allowedMethods("GET", "POST", "PUT", "DELETE")
    }

    /** "/" opens the interactive API docs. */
    override fun addViewControllers(registry: ViewControllerRegistry) {
        registry.addRedirectViewController("/", "/swagger-ui.html")
    }

    @Bean
    fun openApi(): OpenAPI = OpenAPI()
        .info(
            Info().title("EcommerceDIL API").version("v1")
                .description("Harbor & Pine Co. data integration layer: one API, three points of sale (web, mobile app, in-store POS)."),
        )
        .tags(
            listOf(
                Tag().name("Web storefront").description("EcommerceWebApp (Next.js)"),
                Tag().name("Mobile app").description("iOS / Android shopping app"),
                Tag().name("In-store POS").description("Registers in physical stores"),
            ),
        )
}
