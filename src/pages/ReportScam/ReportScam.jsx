import { useState } from "react";
import {
  AlertTriangle,
  FileText,
  MapPin,
  XCircle,
  Globe,
  Clock,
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

const COMMUNITY_ALERTS = [
  {
    name: "Universal Path Ltd.",
    status: "URGENT",
    statusBg: "#FEE2E2",
    statusColor: "#B91C1C",
    description:
      'Reporting massive upfront fees for "guaranteed" Work Visas in Canada.',
    location: "Dubai, UAE",
    time: "Community safety example",
  },
  {
    name: "Visa Express Hub",
    status: "INVESTIGATING",
    statusBg: "#D1FAE5",
    statusColor: "#047857",
    description:
      "Reports of inconsistent document requirements and suspicious requests.",
    location: "Mumbai, India",
    time: "Community safety example",
  },
  {
    name: "EuroMigration Pros",
    status: "URGENT",
    statusBg: "#FEE2E2",
    statusColor: "#B91C1C",
    description: "Reports concerning suspected fake government endorsement seals.",
    location: "Lagos, Nigeria",
    time: "Community safety example",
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

  const handleSubmit = async (e) => {
    e.preventDefault();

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

    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/scam-reports`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          agencyName: agencyName.trim(),
          location: location.trim(),
          category: complaintType,
          description: description.trim(),
          reporterName: fullName.trim(),
          reporterEmail: email.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to submit your report.");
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
      console.error("Scam report submission error:", err);
      setError(err.message || "Cannot connect to the backend.");
    } finally {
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
                Report a Scam & Fraudulent Agency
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
                    placeholder="e.g. Global Visa Partners"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-700"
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
                      className="w-full rounded-lg border border-gray-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-green-700"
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
                  className="w-full cursor-pointer rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-700"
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
                  className="w-full resize-y rounded-lg border border-gray-200 px-3 py-3 text-sm outline-none focus:border-green-700"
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
                  Leave your details if you would like our investigations team to
                  follow up with you.
                </p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <input
                    type="text"
                    maxLength={150}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-700"
                  />

                  <input
                    type="email"
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email Address"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-700"
                  />
                </div>
              </div>

              {/* Feedback */}
              {error && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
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
                {loading ? "Submitting..." : "Submit Official Report"}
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
                  What to watch out for
                </h2>
              </div>

              {[
                {
                  title: "Guaranteed Visas",
                  description:
                    'No agency can "guarantee" a visa. Only government authorities make final decisions.',
                },
                {
                  title: "Cash-Only or Crypto Payments",
                  description:
                    "Legitimate agencies use traceable bank accounts and provide official invoices.",
                },
                {
                  title: "Urgent Action Required",
                  description:
                    "Scammers use artificial time pressure to prevent proper research.",
                },
              ].map((item) => (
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
                    Community Alerts
                  </h2>
                </div>
                <span className="text-xs font-bold text-gray-800">INFO</span>
              </div>

              {COMMUNITY_ALERTS.map((alert, index) => (
                <div
                  key={alert.name}
                  className={`px-5 py-4 ${
                    index !== COMMUNITY_ALERTS.length - 1
                      ? "border-b border-gray-200"
                      : ""
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-gray-900">
                      {alert.name}
                    </h3>
                    <span
                      className="rounded px-2 py-1 text-xs font-bold"
                      style={{
                        backgroundColor: alert.statusBg,
                        color: alert.statusColor,
                      }}
                    >
                      {alert.status}
                    </span>
                  </div>
                  <p className="mb-3 text-xs leading-relaxed text-gray-500">
                    {alert.description}
                  </p>
                  <div className="flex items-center gap-4 text-xs text-gray-400">
                    <span className="flex items-center gap-1">
                      <MapPin size={11} /> {alert.location}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock size={11} /> {alert.time}
                    </span>
                  </div>
                </div>
              ))}
              <div className="px-5 py-4 text-center text-xs text-gray-500">
                Community information examples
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