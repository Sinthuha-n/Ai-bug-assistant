package com.planora.bugassistant.config;

import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
public class SecurityConfig {

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http, HostedProperties hostedProperties)
            throws Exception {
        http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(Customizer.withDefaults())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS));

        if (hostedProperties.enabled()) {
            http
                    .authorizeHttpRequests(auth -> auth
                            .requestMatchers("/api/github/**", "/api/issues/import").denyAll()
                            .requestMatchers(
                                    "/api/bug-reports/draft",
                                    "/api/bug-reports/refine",
                                    "/api/issues/similar",
                                    "/api/projects",
                                    "/api/repositories/inspect",
                                    "/api/repositories/security/explain",
                                    "/api/repositories/security/ticket",
                                    "/api/repositories/security/compare",
                                    "/api/repositories/report/export"
                            ).authenticated()
                            .anyRequest().permitAll()
                    )
                    .oauth2ResourceServer(oauth2 -> oauth2.jwt(Customizer.withDefaults()));
        } else {
            http.authorizeHttpRequests(auth -> auth.anyRequest().permitAll());
        }

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource(HostedProperties hostedProperties) {
        CorsConfiguration config = new CorsConfiguration();
        List<String> origins = hostedProperties.normalizedAllowedOrigins();
        if (!origins.isEmpty()) {
            config.setAllowedOrigins(origins);
        } else if (!hostedProperties.enabled()) {
            config.setAllowedOrigins(List.of(
                    "http://localhost:5173",
                    "http://127.0.0.1:5173",
                    "http://localhost:4173",
                    "http://127.0.0.1:4173"
            ));
        }
        config.setAllowedMethods(List.of("GET", "POST", "OPTIONS"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type"));

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", config);
        return source;
    }
}
