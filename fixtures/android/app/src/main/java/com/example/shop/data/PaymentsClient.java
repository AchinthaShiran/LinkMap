package com.example.shop.data;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;

/** Java + OkHttp. */
public class PaymentsClient {
    private static final String INTENT = "/api/payments/intent";
    private final OkHttpClient http;
    private final String baseUrl;

    public PaymentsClient(OkHttpClient http, String baseUrl) {
        this.http = http;
        this.baseUrl = baseUrl;
    }

    public String createIntent(String json) throws Exception {
        RequestBody body = RequestBody.create(json, MediaType.get("application/json"));
        Request request = new Request.Builder().url(baseUrl + INTENT).post(body).build();
        return http.newCall(request).execute().body().string();
    }

    public String refund(String id) throws Exception {
        Request request = new Request.Builder().url(baseUrl + "/api/payments/" + id + "/refund").delete().build();
        return http.newCall(request).execute().body().string();
    }
}
