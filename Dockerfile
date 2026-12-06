# Stage 1: Build self-contained React + Vite console
FROM node:22-alpine AS ui-build
WORKDIR /frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN mkdir -p /src/main/resources/static && npm run build

# Stage 2: Build Spring Boot executable JAR (Java 23)
FROM maven:3.9-eclipse-temurin-23 AS java-build
WORKDIR /build
COPY pom.xml ./
RUN mvn -B dependency:go-offline
COPY src ./src
COPY config ./config
COPY --from=ui-build /src/main/resources/static ./src/main/resources/static
RUN mvn -B -o package -DskipTests

# Stage 3: Minimal JRE 23 runtime
FROM eclipse-temurin:23-jre-alpine
WORKDIR /app
RUN apk add --no-cache curl
COPY --from=java-build /build/target/vachan-auditor-0.1.0.jar /app/app.jar
COPY config ./config
COPY data ./data

ENV HOST=0.0.0.0 PORT=8000
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS http://127.0.0.1:${PORT}/healthz || exit 1

ENTRYPOINT ["java", "-jar", "/app/app.jar"]
CMD ["all"]
