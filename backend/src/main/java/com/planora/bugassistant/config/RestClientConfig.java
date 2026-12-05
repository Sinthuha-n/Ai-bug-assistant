package com.planora.bugassistant.config;

import java.time.Duration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

@Configuration
@EnableConfigurationProperties({OpenAiProperties.class, GitHubProperties.class, HostedProperties.class, OsvProperties.class})
public class RestClientConfig {

    @Bean
    public RestClient openAiRestClient(RestClient.Builder builder, OpenAiProperties properties) {
        return buildRestClient(builder, properties.baseUrl(), properties.timeoutSeconds(), 20);
    }

    @Bean
    public RestClient githubRestClient(RestClient.Builder builder, GitHubProperties properties) {
        return buildRestClient(builder, properties.baseUrl(), properties.timeoutSeconds(), 15);
    }

    @Bean
    public RestClient osvRestClient(RestClient.Builder builder, OsvProperties properties) {
        return buildRestClient(builder, properties.baseUrl(), properties.timeoutSeconds(), 15);
    }

    private RestClient buildRestClient(
            RestClient.Builder builder,
            String baseUrl,
            int configuredTimeoutSeconds,
            int defaultTimeoutSeconds
    ) {
        int timeoutSeconds = configuredTimeoutSeconds > 0 ? configuredTimeoutSeconds : defaultTimeoutSeconds;
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(Math.min(timeoutSeconds, 10)));
        requestFactory.setReadTimeout(Duration.ofSeconds(timeoutSeconds));

        return builder
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .build();
    }
}
