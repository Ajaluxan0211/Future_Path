
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import API_BASE_URL from "../../config/api";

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
  const [agency, setAgency] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [requiresLogin, setRequiresLogin] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadApplication() {
      try {
        const response = await fetch(API_URL, {
          method: "GET",
          credentials: "include",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        const result = await response.json().catch(() => ({}));

        if (response.status === 401) {
          setRequiresLogin(true);
          return;
        }

        if (!response.ok || !result.success || !result.agency) {
          throw new Error(result.message || "Could not load your application status.");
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
  }, []);

  const applicationStatus = STATUS_COPY[agency?.verificationStatus] || {
    label: "Status unavailable",
    description: "We could not determine the current application status.",
    className: "border-slate-200 bg-slate-50 text-slate-900",
  };

  const submittedDate = agency?.submittedAt
    ? new Date(agency.submittedAt).toLocaleDateString()
    : "";

  return (
    <main className="min-h-screen bg-emerald-50 px-4 py-12">
      <div className="mx-auto max-w-3xl rounded-2xl bg-white p-8 shadow-sm">
        <div className="mb-5 text-4xl">🏢</div>

        <h1 className="text-3xl font-bold text-slate-900">
          Agency Application Status
        </h1>

        {loading ? (
          <p className="mt-6 rounded-xl bg-slate-50 p-5 text-slate-600" role="status">
            Loading your application status…
          </p>
        ) : requiresLogin ? (
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5" role="alert">
            <p className="font-semibold text-amber-900">
              Please log in to view your agency application status.
            </p>
            <Link
              to="/login"
              className="mt-4 inline-block rounded-lg bg-emerald-800 px-5 py-2.5 font-semibold text-white hover:bg-emerald-900"
            >
              Log in
            </Link>
          </div>
        ) : error ? (
          <p className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5 text-red-800" role="alert">
            {error}
          </p>
        ) : agency ? (
          <>
            <p className="mt-4 leading-7 text-slate-600">
              Application status for <span className="font-semibold">{agency.name}</span>.
              {submittedDate && ` Submitted ${submittedDate}.`}
            </p>

            <div className={`mt-6 rounded-xl border p-5 ${applicationStatus.className}`}>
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
          className="mt-8 inline-block rounded-lg bg-emerald-800 px-6 py-3 font-semibold text-white hover:bg-emerald-900"
        >
          Back to Home
        </Link>
      </div>
    </main>
  );
}
