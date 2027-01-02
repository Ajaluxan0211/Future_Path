import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Search,
  Download,
  Filter,
  MapPin,
  Mail,
  Eye,
  X,
  Plus,
  RefreshCw,
} from "lucide-react";
import API_URL from "../../config/api";
import useDialogFocus from "../../hooks/useDialogFocus";

const STATUS_LABELS = {
  NEW: "New",
  INVESTIGATING: "Investigating",
  RESOLVED: "Resolved",
};

const STATUS_STYLES = {
  NEW: "bg-red-100 text-red-800",
  INVESTIGATING: "bg-blue-100 text-blue-800",
  RESOLVED: "bg-emerald-100 text-emerald-800",
};

const PRIORITY_STYLES = {
  HIGH: "bg-red-100 text-red-800",
  MEDIUM: "bg-amber-100 text-amber-800",
  LOW: "bg-slate-100 text-slate-700",
};

function formatDate(date) {
  if (!date) return "Not available";

  return new Date(date).toLocaleString("en-LK", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function getRelativeTime(date) {
  if (!date) return "Unknown date";

  const difference = Date.now() - new Date(date).getTime();
  const minutes = Math.floor(difference / 60000);

  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} minutes ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hours ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} days ago`;

  return new Date(date).toLocaleDateString();
}

function normalizeReport(report) {
  return {
    ...report,
    agency: report.agencyName,
    status: report.status,
    category: report.category,
    priority: report.priority,
    reporter: report.reporterName || "Anonymous",
    location: report.location,
    time: getRelativeTime(report.createdAt),
    evidence: [],
    caseNote: report.adminNote || "",
  };
}

function SummaryCard({ icon: Icon, value, label, note, iconClass }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100">
        <Icon size={19} className={iconClass} />
      </div>

      <p className="mt-3 text-3xl font-bold tracking-tight text-slate-950">
        {value}
      </p>

      <p className="mt-1 text-sm font-medium text-slate-700">{label}</p>

      <p className="mt-2 text-xs text-slate-500">{note}</p>
    </div>
  );
}

export default function ScamReports() {
  const [reports, setReports] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    new: 0,
    investigating: 0,
    resolved: 0,
    highPriority: 0,
  });

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All Status");
  const [categoryFilter, setCategoryFilter] = useState("All Categories");
  const [priorityFilter, setPriorityFilter] = useState("All Priorities");
  const [activeTab, setActiveTab] = useState("All");

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [selectedReport, setSelectedReport] = useState(null);
  const [showNote, setShowNote] = useState(false);
  const [caseNote, setCaseNote] = useState("");
  const closeReportDetails = () => setSelectedReport(null);
  const closeCaseNote = () => setShowNote(false);
  const detailDialogRef = useDialogFocus(Boolean(selectedReport && !showNote), closeReportDetails);
  const noteDialogRef = useDialogFocus(Boolean(showNote && selectedReport), closeCaseNote);

  // --------------------------------------------------
  // Load reports from PostgreSQL
  // --------------------------------------------------

  const fetchReports = useCallback(async () => {
    try {
      const response = await fetch(
        `${API_URL}/api/scam-reports/admin`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Failed to load scam reports."
        );
      }

      const formattedReports = (data.reports || []).map(normalizeReport);

      setReports(formattedReports);
      setStats(
        data.stats || {
          total: formattedReports.length,
          new: formattedReports.filter((r) => r.status === "NEW").length,
          investigating: formattedReports.filter(
            (r) => r.status === "INVESTIGATING"
          ).length,
          resolved: formattedReports.filter(
            (r) => r.status === "RESOLVED"
          ).length,
          highPriority: formattedReports.filter(
            (r) => r.priority === "HIGH"
          ).length,
        }
      );

      setSelectedReport((current) => {
        if (!current) return null;

        return (
          formattedReports.find((report) => report.id === current.id) || null
        );
      });
      setError("");
    } catch (err) {
      console.error("Load scam reports error:", err);
      setError(err.message || "Cannot connect to the backend.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetch(`${API_URL}/api/scam-reports/admin`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.message || "Failed to load scam reports.");
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        const formattedReports = (data.reports || []).map(normalizeReport);
        setReports(formattedReports);
        setStats(
          data.stats || {
            total: formattedReports.length,
            new: formattedReports.filter((report) => report.status === "NEW").length,
            investigating: formattedReports.filter((report) => report.status === "INVESTIGATING").length,
            resolved: formattedReports.filter((report) => report.status === "RESOLVED").length,
            highPriority: formattedReports.filter((report) => report.priority === "HIGH").length,
          }
        );
        setSelectedReport((current) =>
          current
            ? formattedReports.find((report) => report.id === current.id) || null
            : null
        );
        setError("");
      })
      .catch((err) => {
        if (active && err.name !== "AbortError") {
          setError(err.message || "Cannot connect to the backend.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const refreshReports = () => {
    setLoading(true);
    setError("");
    fetchReports();
  };

  // --------------------------------------------------
  // Update report status in PostgreSQL
  // --------------------------------------------------

  const updateStatus = async (report, newStatus) => {
    if (!report || actionLoading) return;

    setActionLoading(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `${API_URL}/api/scam-reports/${report.id}/status`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          cache: "no-store",
          body: JSON.stringify({
            status: newStatus,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to update report status.");
      }

      setNotice(
        `Report status updated to ${STATUS_LABELS[newStatus]}.`
      );

      setLoading(true);
      await fetchReports();
    } catch (err) {
      console.error("Update report status error:", err);
      setError(err.message || "Failed to update status.");
    } finally {
      setActionLoading(false);
    }
  };

  // --------------------------------------------------
  // Save admin investigation note
  // --------------------------------------------------

  const saveCaseNote = async () => {
    if (!selectedReport || !caseNote.trim() || actionLoading) return;

    setActionLoading(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `${API_URL}/api/scam-reports/${selectedReport.id}/note`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          cache: "no-store",
          body: JSON.stringify({
            adminNote: caseNote.trim(),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to save case note.");
      }

      setShowNote(false);
      setCaseNote("");
      setNotice("Investigation note saved successfully.");

      setLoading(true);
      await fetchReports();
    } catch (err) {
      console.error("Save case note error:", err);
      setError(err.message || "Failed to save investigation note.");
    } finally {
      setActionLoading(false);
    }
  };

  // --------------------------------------------------
  // Update report priority
  // --------------------------------------------------

  const updatePriority = async (report, priority) => {
    if (!report || actionLoading) return;

    setActionLoading(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `${API_URL}/api/scam-reports/${report.id}/priority`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          cache: "no-store",
          body: JSON.stringify({ priority }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to update priority.");
      }

      setNotice("Report priority updated successfully.");
      setLoading(true);
      await fetchReports();
    } catch (err) {
      console.error("Update priority error:", err);
      setError(err.message || "Failed to update priority.");
    } finally {
      setActionLoading(false);
    }
  };

  // --------------------------------------------------
  // Filtering
  // --------------------------------------------------

  const categories = useMemo(
    () => [
      "All Categories",
      ...new Set(reports.map((report) => report.category)),
    ],
    [reports]
  );

  const filteredReports = useMemo(() => {
    const query = search.trim().toLowerCase();

    return reports.filter((report) => {
      const matchesSearch =
        !query ||
        report.agency.toLowerCase().includes(query) ||
        report.description.toLowerCase().includes(query) ||
        (report.reporter || "").toLowerCase().includes(query) ||
        report.location.toLowerCase().includes(query);

      const matchesStatus =
        statusFilter === "All Status" ||
        STATUS_LABELS[report.status] === statusFilter;

      const matchesCategory =
        categoryFilter === "All Categories" ||
        report.category === categoryFilter;

      const matchesPriority =
        priorityFilter === "All Priorities" ||
        report.priority === priorityFilter.toUpperCase();

      const matchesTab =
        activeTab === "All" ||
        (activeTab === "New" && report.status === "NEW") ||
        (activeTab === "Investigating" &&
          report.status === "INVESTIGATING") ||
        (activeTab === "Resolved" && report.status === "RESOLVED");

      return (
        matchesSearch &&
        matchesStatus &&
        matchesCategory &&
        matchesPriority &&
        matchesTab
      );
    });
  }, [
    reports,
    search,
    statusFilter,
    categoryFilter,
    priorityFilter,
    activeTab,
  ]);

  // --------------------------------------------------
  // Export reports as CSV
  // --------------------------------------------------

  const handleExport = () => {
    if (!reports.length) {
      setNotice("There are no reports to export.");
      return;
    }

    const headers = [
      "Report ID",
      "Agency",
      "Location",
      "Category",
      "Description",
      "Reporter",
      "Reporter Email",
      "Status",
      "Priority",
      "Admin Note",
      "Created At",
    ];

    const escapeCSV = (value) =>
      `"${String(value ?? "").replace(/"/g, '""')}"`;

    const rows = reports.map((report) =>
      [
        report.id,
        report.agencyName,
        report.location,
        report.category,
        report.description,
        report.reporterName || "Anonymous",
        report.reporterEmail || "",
        report.status,
        report.priority,
        report.adminNote || "",
        report.createdAt,
      ]
        .map(escapeCSV)
        .join(",")
    );

    const csv = [headers.map(escapeCSV).join(","), ...rows].join("\n");
    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "futurepath-scam-reports.csv";
    link.click();

    URL.revokeObjectURL(url);
  };

  // --------------------------------------------------
  // Reset filters
  // --------------------------------------------------

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("All Status");
    setCategoryFilter("All Categories");
    setPriorityFilter("All Priorities");
    setActiveTab("All");
  };

  return (
    <div className="min-w-0 space-y-5 pb-5 text-slate-900">
      {/* Notification */}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm font-medium text-emerald-800 shadow-sm">
          <CheckCircle2 size={18} />
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="ml-auto"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Page heading */}
      <section className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
            <AlertTriangle size={22} />
          </div>

          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              Scam Reports
            </h1>
            <p className="text-sm text-slate-600">
              Investigate and manage community-reported fraudulent agencies.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={refreshReports}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw size={16} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download size={16} />
            Export Reports
          </button>
        </div>
      </section>

      {/* Statistics */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          icon={AlertTriangle}
          value={stats.new}
          label="New Reports"
          note="Awaiting review"
          iconClass="text-red-600"
        />

        <SummaryCard
          icon={Clock}
          value={stats.investigating}
          label="Under Investigation"
          note="Currently being reviewed"
          iconClass="text-blue-600"
        />

        <SummaryCard
          icon={CheckCircle2}
          value={stats.resolved}
          label="Resolved"
          note="Investigation completed"
          iconClass="text-emerald-600"
        />

        <SummaryCard
          icon={ShieldCheck}
          value={stats.total}
          label="Total Reports"
          note={`${stats.highPriority} active high-priority reports`}
          iconClass="text-indigo-600"
        />
      </section>

      {/* Filters */}
      <section className="space-y-4">
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-5">
          <label className="relative xl:col-span-1">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search agency, keyword or location..."
              className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
            />
          </label>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"
          >
            {[
              "All Status",
              "New",
              "Investigating",
              "Resolved",
            ].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"
          >
            {categories.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"
          >
            {["All Priorities", "High", "Medium", "Low"].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"
          >
            <Filter size={15} />
            Reset Filters
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            ["All", stats.total],
            ["New", stats.new],
            ["Investigating", stats.investigating],
            ["Resolved", stats.resolved],
          ].map(([tab, count]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === tab
                  ? "border-[#075B3C] bg-[#075B3C] text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-emerald-50"
              }`}
            >
              {tab} ({count})
            </button>
          ))}
        </div>
      </section>

      {/* Reports */}
      <section className="space-y-3">
        {loading ? (
          <div className="rounded-xl border border-slate-100 bg-white px-5 py-14 text-center text-sm text-slate-500">
            Loading reports from PostgreSQL...
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-14 text-center">
            <Search className="mx-auto text-slate-400" size={30} />
            <h3 className="mt-3 font-semibold text-slate-800">
              No reports found
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              No database reports match your search or filters.
            </p>
          </div>
        ) : (
          filteredReports.map((report) => (
            <article
              key={report.id}
              className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm transition hover:border-slate-200 sm:p-5"
            >
              <div className="flex flex-col justify-between gap-4 xl:flex-row">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        report.status === "RESOLVED"
                          ? "bg-emerald-600"
                          : report.priority === "HIGH"
                            ? "bg-red-600"
                            : report.status === "INVESTIGATING"
                              ? "bg-blue-600"
                              : "bg-slate-500"
                      }`}
                    />

                    <h2 className="text-base font-bold sm:text-lg">
                      {report.agency}
                    </h2>

                    <span
                      className={`rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-wide ${
                        STATUS_STYLES[report.status]
                      }`}
                    >
                      {STATUS_LABELS[report.status]}
                    </span>

                    <span
                      className={`rounded-full px-2 py-1 text-[10px] font-semibold ${
                        PRIORITY_STYLES[report.priority]
                      }`}
                    >
                      {report.priority} Priority
                    </span>

                    <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] text-slate-700">
                      {report.category}
                    </span>
                  </div>

                  <p className="ml-4 mt-2 text-[11px] text-slate-500">
                    Reported by: {report.reporter} â€¢ {report.location} â€¢{" "}
                    {report.time}
                  </p>

                  <p className="mt-3 text-sm leading-6 text-slate-800">
                    {report.description}
                  </p>

                  {report.reporterEmail && (
                    <p className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                      <Mail size={13} />
                      {report.reporterEmail}
                    </p>
                  )}

                  {report.adminNote && (
                    <div className="mt-3 rounded-lg bg-blue-50 px-3 py-2.5 text-xs leading-5 text-blue-900">
                      <strong>Investigation note:</strong> {report.adminNote}
                    </div>
                  )}

                  <p className="mt-3 text-[10px] text-slate-400">
                    Submitted: {formatDate(report.createdAt)}
                  </p>
                </div>

                {/* Actions */}
                <div className="flex shrink-0 flex-wrap items-start gap-2 xl:max-w-[400px] xl:justify-end">
                  {report.status === "NEW" && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() =>
                        updateStatus(report, "INVESTIGATING")
                      }
                      className="rounded-lg bg-blue-100 px-3 py-2 text-xs font-semibold text-blue-950 hover:bg-blue-200 disabled:opacity-50"
                    >
                      Mark Investigating
                    </button>
                  )}

                  {report.status !== "RESOLVED" && (
                    <>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => {
                          setSelectedReport(report);
                          setCaseNote(report.adminNote || "");
                          setShowNote(true);
                        }}
                        className="rounded-lg bg-blue-100 px-3 py-2 text-xs font-semibold text-blue-950 hover:bg-blue-200 disabled:opacity-50"
                      >
                        <span className="flex items-center gap-1">
                          <Plus size={13} />
                          Add Case Note
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => updateStatus(report, "RESOLVED")}
                        className="rounded-lg bg-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-300 disabled:opacity-50"
                      >
                        Resolve
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedReport(report)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-200"
                  >
                    View Details <Eye size={13} />
                  </button>

                  <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5 text-xs">
                    Priority
                    <select
                      value={report.priority}
                      disabled={actionLoading}
                      onChange={(e) =>
                        updatePriority(report, e.target.value)
                      }
                      className="bg-transparent font-semibold outline-none"
                    >
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                    </select>
                  </label>
                </div>
              </div>
            </article>
          ))
        )}
      </section>

      <p className="text-xs text-slate-500">
        Showing {filteredReports.length} of {reports.length} database reports.
      </p>

      {/* Report details drawer */}
      {selectedReport && !showNote && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/30">
          <button
            type="button"
            aria-label="Close report details"
            aria-hidden="true"
            tabIndex={-1}
            onClick={closeReportDetails}
            className="absolute inset-0 cursor-default"
          />

          <aside ref={detailDialogRef} role="dialog" aria-modal="true" aria-labelledby="scam-report-details-title" tabIndex={-1} className="relative z-10 flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
            <header className="flex items-center justify-between border-b border-slate-100 px-5 py-5">
              <div>
                <h2 id="scam-report-details-title" className="text-lg font-bold">Report Details</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Report #{selectedReport.id}
                </p>
              </div>

              <button
                type="button"
                onClick={closeReportDetails}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </header>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Reported agency
                </p>

                <h3 className="mt-2 text-xl font-bold">
                  {selectedReport.agency}
                </h3>

                <p className="mt-2 text-sm text-slate-600">
                  {selectedReport.category}
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      STATUS_STYLES[selectedReport.status]
                    }`}
                  >
                    {STATUS_LABELS[selectedReport.status]}
                  </span>

                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      PRIORITY_STYLES[selectedReport.priority]
                    }`}
                  >
                    {selectedReport.priority} Priority
                  </span>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold">
                  Complaint description
                </h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {selectedReport.description}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-100 p-3">
                  <p className="text-xs text-slate-500">Reporter</p>
                  <p className="mt-1 text-sm font-semibold">
                    {selectedReport.reporter}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-100 p-3">
                  <p className="text-xs text-slate-500">Location</p>
                  <p className="mt-1 flex items-center gap-1 text-sm font-semibold">
                    <MapPin size={13} />
                    {selectedReport.location}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-100 p-3">
                  <p className="text-xs text-slate-500">Reporter email</p>
                  <p className="mt-1 break-all text-sm font-semibold">
                    {selectedReport.reporterEmail || "Not provided"}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-100 p-3">
                  <p className="text-xs text-slate-500">Submitted</p>
                  <p className="mt-1 text-sm font-semibold">
                    {formatDate(selectedReport.createdAt)}
                  </p>
                </div>
              </div>

              {selectedReport.adminNote && (
                <div className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">
                  <strong>Investigation note</strong>
                  <p className="mt-1">{selectedReport.adminNote}</p>
                </div>
              )}
            </div>

            <footer className="flex flex-wrap gap-2 border-t border-slate-100 p-4">
              {selectedReport.status !== "RESOLVED" && (
                <>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() =>
                      updateStatus(selectedReport, "INVESTIGATING")
                    }
                    className="flex-1 rounded-lg bg-blue-100 px-3 py-2.5 text-sm font-semibold text-blue-950 hover:bg-blue-200 disabled:opacity-50"
                  >
                    Investigate
                  </button>

                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() =>
                      updateStatus(selectedReport, "RESOLVED")
                    }
                    className="flex-1 rounded-lg bg-[#075B3C] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#06482F] disabled:opacity-50"
                  >
                    Resolve Report
                  </button>
                </>
              )}
            </footer>
          </aside>
        </div>
      )}

      {/* Case note modal */}
      {showNote && selectedReport && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/40 p-4">
          <div ref={noteDialogRef} role="dialog" aria-modal="true" aria-labelledby="scam-note-title" tabIndex={-1} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="scam-note-title" className="text-lg font-bold">Add Case Note</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {selectedReport.agency}
                </p>
              </div>

              <button
                type="button"
                onClick={closeCaseNote}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"
                aria-label="Close note form"
              >
                <X size={18} />
              </button>
            </div>

            <label className="mt-5 block text-sm font-medium text-slate-700">
              Investigation notes
              <textarea
                value={caseNote}
                onChange={(e) => setCaseNote(e.target.value)}
                rows={5}
                maxLength={5000}
                placeholder="Record findings, actions taken, or follow-up requirements..."
                className="mt-2 w-full resize-y rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
              />
            </label>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeCaseNote}
                className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={!caseNote.trim() || actionLoading}
                onClick={saveCaseNote}
                className="rounded-lg bg-[#075B3C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#06482F] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {actionLoading ? "Saving..." : "Save Note"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
