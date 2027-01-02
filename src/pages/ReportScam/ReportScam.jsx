import { useRef, useState } from "react";
import {
  AlertTriangle,
  FileText,
  MapPin,
  XCircle,
  Globe,
  Send,
  ShieldAlert,
  CheckCircle2,
} from "lucide-react";
import API_URL from "../../config/api";

const COMPLAINT_TYPES = [
  "Select a category",
  "Fake visa promise",
  "Fraudulent payment request",
  "Fake documents",
  "Unlicensed agency",
  "Misleading information",
  "Poor service",
  "Other",
];

const PREVENTION_GUIDANCE = [
  {
    title: "Verify outcome claims",
    description:
      "Check visa, admission, and eligibility claims with the relevant official authority or education provider.",
  },
  {
    title: "Review payment terms",
    description:
      "Ask for fees, payment recipients, and refund terms in writing, and keep copies of receipts.",
  },
  {
    title: "Take time to decide",
    description:
      "Review documents and deadlines carefully before paying or sharing personal information.",
  },
];

export default function ReportScam() {
  const [agencyName, setAgencyName] = useState("");
  const [location, setLocation] = useState("");
  const [complaintType, setComplaintType] = useState("Select a category");
  const [description, setDescription] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const submitLock = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLock.current) return;

    setMessage("");
    setError("");

    if (
      !agencyName.trim() ||
      !location.trim() ||
      complaintType === "Select a category" ||
      !description.trim()
    ) {
      setError("Please complete all required fields.");
      return;
    }

    if (description.trim().length < 10) {
      setError("Please provide at least 10 characters in the description.");
      return;
    }

    submitLock.current = true;
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/scam-reports`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({
          agencyName: agencyName.trim(),
          location: location.trim(),
          category: complaintType,
          description: description.trim(),
          reporterName: fullName.trim(),
          reporterEmail: email.trim(),
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok || !data.success) {
        throw new Error(
          response.status === 429
            ? data?.message || "Too many reports were submitted recently. Please try again later."
            : data?.message || "Unable to submit your report. Please try again."
        );
      }

      setMessage(
        `Your report was submitted successfully. Reference: ${data.report.id}`
      );

      setAgencyName("");
      setLocation("");
      setComplaintType("Select a category");
      setDescription("");
      setFullName("");
      setEmail("");
    } catch (err) {
      setError(err.message || "Cannot connect to the backend.");
    } finally {
      submitLock.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen" style={{ backgroundColor: "#F0F7F4" }}>
      {/* Red header */}
      <section
        className="w-full"
        style={{
          background: "linear-gradient(90deg, #C91414 0%, #981B1B 100%)",
        }}
      >
        <div className="mx-auto max-w-5xl px-6 py-8">
          <div className="flex items-center gap-5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white">
              <AlertTriangle
                size={30}
                strokeWidth={2.5}
                style={{ color: "#C91414" }}
              />
            </div>

            <div>
              <h1 className="text-3xl font-bold leading-tight text-white">
                Report a concern about a possible scam
              </h1>
              <p className="mt-2 text-sm text-white/90">
                Help us protect the migration community by reporting suspicious behavior.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Main content */}
      <main className="mx-auto max-w-5xl px-6 py-8">
        <div className="flex items-start gap-6">
          {/* Report form */}
          <div className="min-w-0 flex-1">
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-gray-200 bg-white p-7 shadow-sm"
            >
              <div className="mb-6 flex items-center gap-3">
                <FileText size={21} style={{ color: "#0D8060" }} />
                <h2 className="text-lg font-bold text-gray-900">
                  Incident Details
                </h2>
              </div>

              {/* Agency and location */}
              <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-xs font-bold uppercase tracking-wide text-gray-700">
                    Agency Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={150}
                    value={agencyName}
                    onChange={(e) => setAgencyName(e.target.value)}
                    placeholder="Enter the agency or business name"
          className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
                    style={{ backgroundColor: "#F0F7F4" }}
                  />
                </div>

                <div>
                  <label className="mb-2 block text-xs font-bold uppercase tracking-wide text-gray-700">
                    Location *
                  </label>
                  <div className="relative">
                    <MapPin
                      size={17}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                    />
                    <input
                      type="text"
                      required
                      maxLength={150}
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="City or Country"
          className="w-full rounded-lg border border-gray-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
                      style={{ backgroundColor: "#F0F7F4" }}
                    />
                  </div>
                </div>
              </div>

              {/* Complaint type */}
              <div className="mb-5">
                <label className="mb-2 block text-xs font-bold uppercase tracking-wide text-gray-700">
                  Complaint Type *
                </label>
                <select
                  required
                  value={complaintType}
                  onChange={(e) => setComplaintType(e.target.value)}
          className="w-full cursor-pointer rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
                  style={{ backgroundColor: "#F0F7F4" }}
                >
                  {COMPLAINT_TYPES.map((type) => (
                    <option key={type} value={type} disabled={type === "Select a category"}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              {/* Description */}
              <div className="mb-5">
                <label className="mb-2 block text-xs font-bold uppercase tracking-wide text-gray-700">
                  Detailed Description *
                </label>
                <textarea
                  required
                  minLength={10}
                  maxLength={5000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Please provide specific details about the interaction, dates, and amounts requested..."
                  rows={7}
          className="w-full resize-y rounded-lg border border-gray-200 px-3 py-3 text-sm outline-none focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
                  style={{ backgroundColor: "#F0F7F4" }}
                />
                <p className="mt-1 text-right text-xs text-gray-400">
                  {description.length}/5000
                </p>
              </div>

              {/* Contact details */}
              <div
                className="mb-5 rounded-lg p-4"
                style={{ backgroundColor: "#E7EFEA" }}
              >
                <div className="mb-2 flex items-center gap-2">
                  <ShieldAlert size={15} style={{ color: "#374151" }} />
                  <h3 className="text-sm font-bold text-gray-900">
                    Contact Information
                    <span className="font-normal text-gray-500"> (Optional)</span>
                  </h3>
                </div>

                <p className="mb-4 text-xs leading-relaxed text-gray-500">
                  Optional contact details are saved with your report for
                  administrator review. Do not include sensitive account or
                  identity information.
                </p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <input
                    type="text"
                    maxLength={150}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Full Name"
          className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
                  />

                  <input
                    type="email"
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email Address"
          className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
                  />
                </div>
              </div>

              {/* Feedback */}
              {error && (
                <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              {message && (
                <div className="mb-4 flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
                  <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
                  <span>{message}</span>
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-lg py-3 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                style={{ backgroundColor: "#C91414" }}
              >
                <Send size={16} />
                {loading ? "Submitting..." : "Submit report"}
              </button>

              <p className="mt-3 text-center text-xs text-gray-400">
                By submitting, you agree that the information provided is accurate
                to the best of your knowledge.
              </p>
            </form>
          </div>

          {/* Right sidebar */}
          <aside className="hidden w-72 shrink-0 flex-col gap-4 lg:flex">
            <div
              className="rounded-2xl p-6"
              style={{
                backgroundColor: "#520000",
                borderLeft: "3px solid #E31B23",
              }}
            >
              <div className="mb-5 flex items-center gap-3">
                <AlertTriangle size={20} className="text-red-500" />
                <h2 className="text-lg font-bold text-white">
                  General precautions
                </h2>
              </div>

              {PREVENTION_GUIDANCE.map((item) => (
                <div key={item.title} className="mb-5 flex gap-3 last:mb-0">
                  <XCircle size={18} className="shrink-0 text-red-500" />
                  <div>
                    <h3 className="mb-1 text-sm font-bold text-white">
                      {item.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-white/80">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
              <div
                className="flex items-center justify-between border-b border-gray-200 px-5 py-4"
                style={{ backgroundColor: "#F0F7F4" }}
              >
                <div className="flex items-center gap-2.5">
                  <Globe size={18} style={{ color: "#0D8060" }} />
                  <h2 className="text-lg font-bold text-gray-900">
                    Public scam alerts
                  </h2>
                </div>
                <span className="text-xs font-bold text-gray-800">STATUS</span>
              </div>
              <div className="px-5 py-6 text-center">
                <p className="text-sm font-semibold text-gray-800">
                  No public scam alerts are currently available.
                </p>
                <p className="mt-2 text-xs leading-relaxed text-gray-500">
                  Reports submitted here are available to administrators for
                  review and are not displayed as public allegations.
                </p>
              </div>
            </div>

            <div
              className="rounded-2xl p-6 text-center"
              style={{
                background:
                  "linear-gradient(135deg, #073B32 0%, #0D8060 100%)",
              }}
            >
              <h3 className="text-base font-bold leading-relaxed text-white">
                Help protect the migration community.
              </h3>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
