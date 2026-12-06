package com.vachan.auditor.engine;

import com.vachan.auditor.model.AuditVerdict;
import com.vachan.auditor.model.CallTranscript;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

/** Bounded-queue asynchronous audit pipeline protecting memory under burst loads. */
public final class AsyncAuditPipeline implements AutoCloseable {
    private final AuditEngine engine;
    private final ThreadPoolExecutor executor;
    private final Consumer<AuditVerdict> onComplete;

    public AsyncAuditPipeline(AuditEngine engine, int workers, int queueCapacity, Consumer<AuditVerdict> onComplete) {
        this.engine = engine;
        this.onComplete = onComplete;
        this.executor = new ThreadPoolExecutor(
                Math.max(1, workers),
                Math.max(1, workers),
                30L,
                TimeUnit.SECONDS,
                new ArrayBlockingQueue<>(Math.max(8, queueCapacity)),
                r -> {
                    Thread t = new Thread(r, "vachan-audit-worker");
                    t.setDaemon(true);
                    return t;
                }
        );
    }

    public CompletableFuture<AuditVerdict> submit(CallTranscript call) {
        try {
            return CompletableFuture.supplyAsync(() -> {
                AuditVerdict v = engine.audit(call, true);
                if (onComplete != null) {
                    onComplete.accept(v);
                }
                return v;
            }, executor);
        } catch (RejectedExecutionException full) {
            engine.metrics().recordQueueDrop();
            throw full;
        }
    }

    public int queueDepth() {
        return executor.getQueue().size();
    }

    @Override
    public void close() {
        executor.shutdown();
    }
}
