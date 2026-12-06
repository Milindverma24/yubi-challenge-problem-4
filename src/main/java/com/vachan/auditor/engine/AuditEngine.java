package com.vachan.auditor.engine;

import com.vachan.auditor.engine.PolicyCompiler.CompiledPolicy;
import com.vachan.auditor.model.AuditVerdict;
import com.vachan.auditor.model.CallTranscript;
import com.vachan.auditor.model.LedgerEntry;
import com.vachan.auditor.model.Severity;
import com.vachan.auditor.model.Utterance;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Top-level real-time compliance audit engine orchestrating policy, Tier-1, FSM,
 * Tier-2 semantic classification, hash-chained audit ledger, circuit breaker, and metrics.
 */
public final class AuditEngine {
    public static final int MAX_OPEN_SESSIONS = 10_000;

    private final PolicyStore policyStore;
    private final SemanticClassifier semantic;
    private final AuditLedger ledger;
    private final AgentCircuitBreaker breaker;
    private final EngineMetrics metrics;
    private final ConcurrentHashMap<String, CallSession> openSessions = new ConcurrentHashMap<>();

    public AuditEngine(PolicyStore policyStore, SemanticClassifier semantic) {
        this.policyStore = policyStore;
        this.semantic = semantic;
        this.ledger = new AuditLedger("vachan-live");
        this.breaker = new AgentCircuitBreaker();
        this.metrics = new EngineMetrics();
    }

    public PolicyStore policyStore() {
        return policyStore;
    }

    public SemanticClassifier semantic() {
        return semantic;
    }

    public AuditLedger ledger() {
        return ledger;
    }

    public AgentCircuitBreaker breaker() {
        return breaker;
    }

    public EngineMetrics metrics() {
        return metrics;
    }

    public AuditVerdict audit(CallTranscript call) {
        return audit(call, true);
    }

    public AuditVerdict audit(CallTranscript call, boolean commitToLedger) {
        policyStore.maybeReload();
        CompiledPolicy policy = policyStore.current();
        boolean preTripped = breaker.isTripped(call.agentId());
        CallSession session = new CallSession(call, policy, semantic, false, preTripped);
        for (Utterance u : call.utterances()) {
            session.feed(u);
        }
        return finishSession(session, commitToLedger);
    }

    public CallSession openSession(CallTranscript header, boolean strictHalt) {
        if (openSessions.size() >= MAX_OPEN_SESSIONS) {
            throw new TooManySessionsException("Maximum open session capacity reached (" + MAX_OPEN_SESSIONS + ")");
        }
        policyStore.maybeReload();
        CompiledPolicy policy = policyStore.current();
        boolean preTripped = breaker.isTripped(header.agentId());
        CallSession session = new CallSession(header, policy, semantic, strictHalt, preTripped);
        if (openSessions.putIfAbsent(header.callId(), session) != null) {
            throw new DuplicateSessionException("Session already open: " + header.callId());
        }
        return session;
    }

    public CallSession getSession(String callId) {
        return openSessions.get(callId);
    }

    public boolean deleteSession(String callId) {
        return openSessions.remove(callId) != null;
    }

    public List<CallSession> listSessions() {
        return List.copyOf(openSessions.values());
    }

    public AuditVerdict closeSession(String callId) {
        CallSession session = openSessions.remove(callId);
        if (session == null) {
            return null;
        }
        return finishSession(session, true);
    }

    private AuditVerdict finishSession(CallSession session, boolean commit) {
        AuditVerdict base = session.finalizeSession();
        if (!commit) {
            return base;
        }
        boolean hasCritical = base.maxSeverity() == Severity.CRITICAL;
        boolean postTripped = breaker.record(base.agentId(), hasCritical, session.policy());
        AuditVerdict withBreaker = new AuditVerdict(
                base.callId(),
                base.agentId(),
                base.policyId(),
                base.action(),
                base.maxSeverity(),
                base.utterancesAudited(),
                base.violations(),
                base.haltedAtIdx(),
                base.auditLatencyUs(),
                base.transcriptDigest(),
                "",
                base.breakerTripped() || postTripped,
                base.fsmMilestones()
        );
        LedgerEntry entry = ledger.append(withBreaker);
        AuditVerdict committed = withBreaker.withLedgerCommit(entry.seq(), entry.entryHash());
        metrics.record(committed);
        return committed;
    }

    public Map<String, Object> metricsSnapshot() {
        return metrics.snapshot();
    }

    public static final class DuplicateSessionException extends RuntimeException {
        public DuplicateSessionException(String msg) {
            super(msg);
        }
    }

    public static final class TooManySessionsException extends RuntimeException {
        public TooManySessionsException(String msg) {
            super(msg);
        }
    }
}
