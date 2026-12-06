# EcommerceDIL - Kotlin / Spring Boot API image
# Build stage: compile the fat jar with the Gradle wrapper (dependencies cached in their own layer).
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
COPY gradlew settings.gradle.kts build.gradle.kts ./
COPY gradle ./gradle
RUN ./gradlew --no-daemon dependencies > /dev/null
COPY src ./src
RUN ./gradlew --no-daemon bootJar

# Runtime stage: JRE only, non-root user.
FROM eclipse-temurin:21-jre
WORKDIR /app
RUN useradd --system --uid 10001 dil
COPY --from=build /src/build/libs/ecommerce-dil.jar ./ecommerce-dil.jar
USER dil
ENV SERVER_PORT=8080
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "/app/ecommerce-dil.jar"]
