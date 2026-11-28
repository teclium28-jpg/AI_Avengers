import React, { useState } from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import {
  OperationalProvider,
  useOperational,
} from "./context/OperationalContext";
import { AppLayout } from "./components/layout/AppLayout";
import { DashboardView } from "./views/DashboardView";
import { PracticeDeskView } from "./views/PracticeDeskView";
import { CentersView } from "./views/CentersView";
import { DataIntakeView } from "./views/DataIntakeView";
import { ReconciliationView } from "./views/ReconciliationView";
import { AuditLedgerView } from "./views/AuditLedgerView";
import { LoginView } from "./views/LoginView";
import { CommunityRequestView } from "./views/CommunityRequestView";
import { ReviewAcceptModal } from "./components/modals/ReviewAcceptModal";
import { RecordMovementModal } from "./components/modals/RecordMovementModal";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { InputCommitPanel } from "./components/InputCommitPanel";
import { InterventionPanel } from "./components/InterventionPanel";

const AuthenticatedTerminal: React.FC = () => {
  const {
    activePage,
    periodId,
    setPeriodId,
    loading,
    error,
    notice,
    previewError,
    refresh,
    workspace,
  } = useOperational();
  const { session, currentUser } = useAuth();
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [isRecordMovementModalOpen, setIsRecordMovementModalOpen] =
    useState(false);

  return (
    <AppLayout
      onOpenPublishModal={() => setIsPublishModalOpen(true)}
      onOpenRecordMovementModal={() => setIsRecordMovementModalOpen(true)}
    >
      <div className="mb-4 flex flex-wrap gap-3 items-center text-sm">
        <label>
          Planning period{" "}
          <select
            aria-label="Planning period"
            value={periodId}
            onChange={(e) => setPeriodId(e.target.value)}
            className="border rounded p-2 ml-2"
          >
            {session?.periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} ({p.status})
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={loading}
          onClick={() => void refresh().catch(() => {})}
          className="border rounded p-2"
        >
          {loading ? "Loading…" : "Refresh server data"}
        </button>
        <span>
          {!workspace
            ? "Period data unavailable"
            : workspace.period.provenance === "simulated"
              ? "Synthetic demonstration data"
              : "Reported operational data"}
        </span>
      </div>
      {!periodId && (
        <p role="alert">
          No planning period is assigned. Ask your administrator to provision a
          period.
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 p-3 bg-rose-50 text-rose-800">
          {error} Writes require a reachable server.
        </p>
      )}
      {notice && (
        <p role="status" className="mb-4 p-3 bg-emerald-50 text-emerald-800">
          {notice}
        </p>
      )}
      {workspace?.truncated &&
        Object.values(workspace.truncated).some(Boolean) && (
          <p role="alert" className="mb-4 p-3 bg-amber-50 text-amber-900">
            Some history lists are paged or limited. Reconciliation totals include every visible shipment in this period.
          </p>
        )}
      {previewError && (
        <p role="alert" className="mb-4 p-3 bg-amber-50 text-amber-900">
          Draft conflict: {previewError}
        </p>
      )}
      {currentUser?.role === "admin" && activePage === "studio" && (
        <InputCommitPanel />
      )}
      {activePage === "studio" && <InterventionPanel />}
      {activePage === "dashboard" &&
        (currentUser?.role === "hub_operator" ? (
          <ReconciliationView
            onOpenRecordModal={() => setIsRecordMovementModalOpen(true)}
          />
        ) : (
          <DashboardView />
        ))}
      {activePage === "studio" && (
        <PracticeDeskView
          onOpenAcceptModal={() => setIsPublishModalOpen(true)}
        />
      )}
      {activePage === "centers" && <CentersView />}
      {activePage === "intake" && currentUser?.role === "admin" && (
        <DataIntakeView />
      )}
      {activePage === "reconciliation" && (
        <ReconciliationView
          onOpenRecordModal={() => setIsRecordMovementModalOpen(true)}
        />
      )}
      {activePage === "audit" && <AuditLedgerView />}
      {activePage === "community_request" && <CommunityRequestView />}

      {/* Published Plan Modal */}
      <ReviewAcceptModal
        isOpen={isPublishModalOpen}
        onClose={() => setIsPublishModalOpen(false)}
      />

      {/* Movement Waybill Modal */}
      <RecordMovementModal
        isOpen={isRecordMovementModalOpen}
        onClose={() => setIsRecordMovementModalOpen(false)}
      />
    </AppLayout>
  );
};

const RootRouter: React.FC = () => {
  const { isAuthenticated, currentUser, loading, organizationId } = useAuth();

  if (loading && !isAuthenticated)
    return (
      <p className="p-8" role="status">
        Restoring session…
      </p>
    );

  if (!isAuthenticated || !currentUser) {
    return <LoginView />;
  }

  return (
    <OperationalProvider
      key={currentUser.id + ":" + organizationId + ":" + currentUser.role}
    >
      <AuthenticatedTerminal />
    </OperationalProvider>
  );
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <RootRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
};

export default App;
