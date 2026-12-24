
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import API_BASE_URL from "../../config/api";
import useAuth from "../../auth/useAuth";

const API_URL = `${API_BASE_URL}/api/agency/mine`;

const STATUS_COPY = {
  PENDING: {
    label: "Pending verification",
    description: "Your application is awaiting verification.",
    className: "border-amber-200 bg-amber-50 text-amber-900",
  },
  APPROVED: {
    label: "Approved",
    description: "Your agency application has been approved.",
    className: "border-emerald-200 bg-emerald-50 text-emerald-900",
  },
  REJECTED: {
    label: "Rejected",
    description: "Your agency application was not approved.",
    className: "border-red-200 bg-red-50 text-red-900",
  },
};

export default function AgencyApplicationStatus() {
  const { refreshSession } = useAuth();
  const [agency, setAgency] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [requiresLogin, setRequiresLogin] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadApplication() {
      try {
        const response = await fetch(API_URL, {
          method: "GET",
          credentials: "include",
          cache: "no-store",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        const result = await response.json().catch(() => ({}));

        if (response.status === 401) {
          await refreshSession();
          setRequiresLogin(true);
          return;
        }

        if (response.status === 404) {
          throw new Error("No agency application is associated with this account.");
        }

        if (!response.ok || !result.success || !result.agency) {
          throw new Error(response.status >= 500
            ? "Could not load your application status. Please try again."
            : result.message || "Could not load your application status.");
        }

        setAgency(result.agency);
      } catch (requestError) {
        if (requestError.name !== "AbortError") {
          setError(requestError.message || "Could not load your application status.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadApplication();
    return () => controller.abort();
  }, [refreshSession, retryCount]);

  const applicationStatus = STATUS_COPY[agency?.verificationStatus] || {
    label: "Status unavailable",
    description: "We could not determine the current application status.",
    className: "border-slate-200 bg-slate-50 text-slate-900",
  };

  const submittedDate = agency?.submittedAt
    ? new Date(agency.submittedAt).toLocaleDateString()
    : "";

  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl" aria-labelledby="agency-application-status-title">
      <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <div className="mb-5 text-4xl">ðŸ¢</div>

        <h1 id="agency-application-status-title" className="break-words text-2xl font-bold text-slate-900 sm:text-3xl">
          Agency Application Status
        </h1>

        {loading ? (
          <p className="mt-6 rounded-xl bg-slate-50 p-5 text-slate-600" role="status">
            Loading your application statusâ€¦
          </p>
        ) : requiresLogin ? (
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5" role="alert">
            <p className="font-semibold text-amber-900">
              Please log in to view your agency application status.
            </p>
            <Link
              to="/login"
              state={{ from: { pathname: "/agency/application-status" }, role: 'agency' }}
              className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-emerald-800 px-5 py-2.5 font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
            >
              Log in
            </Link>
          </div>
        ) : error ? (
          <div className="mt-6 min-w-0 rounded-xl border border-red-200 bg-red-50 p-5 text-red-800" role="alert">
            <p className="break-words [overflow-wrap:anywhere]">{error}</p>
            <button
              type="button"
              onClick={() => {
                setAgency(null);
                setError("");
                setRequiresLogin(false);
                setLoading(true);
                setRetryCount((count) => count + 1);
              }}
              className="mt-3 min-h-11 rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-800"
            >
              Retry
            </button>
          </div>
        ) : agency ? (
          <>
            <p className="mt-4 break-words leading-7 text-slate-600 [overflow-wrap:anywhere]">
              Application status for <span className="font-semibold">{agency.name}</span>.
              {submittedDate && ` Submitted ${submittedDate}.`}
            </p>

            <div className={`mt-6 min-w-0 break-words rounded-xl border p-5 [overflow-wrap:anywhere] ${applicationStatus.className}`}>
              <h2 className="font-semibold">Agency application status</h2>
              <p className="mt-2 text-sm">{applicationStatus.description}</p>
              <p className="mt-3 font-bold">Status: {applicationStatus.label}</p>
              {agency.verificationStatus === "REJECTED" && agency.rejectionReason && (
                <p className="mt-3 text-sm">Review notes: {agency.rejectionReason}</p>
              )}
            </div>
          </>
        ) : null}

        <Link
          to="/"
          className="mt-8 inline-flex min-h-11 items-center rounded-lg bg-emerald-800 px-6 py-3 font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
        >
          Back to Home
        </Link>
      </div>
    </main>
  );
}
