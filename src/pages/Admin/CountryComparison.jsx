
import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  Pencil,
  Eye,
  X,
  Save,
  RefreshCw,
  Trash2,
} from "lucide-react";
import API_BASE_URL from "../../config/api";
import useDialogFocus from "../../hooks/useDialogFocus";

const API_URL = `${API_BASE_URL}/api/countries`;

const EMPTY_FORM = {
  name: "",
  code: "",
  flag: "ðŸŒ",
  region: "Asia Pacific",
  status: "ACTIVE",
  image: "",
  description: "",
  tuitionMin: 0,
  tuitionMax: 0,
  tuitionCurrency: "USD",
  visaFee: "",
  processingTime: "",
  postStudyWork: "",
  costOfLiving: "",
  prPathway: "",
  popularCourses: "",
  approval: 0,
  universities: 0,
  scholarships: 0,
  tags: "",
  visas: "",
  seoTitle: "",
  seoDescription: "",
};

const STATUS_OPTIONS = ["ACTIVE", "INACTIVE", "PENDING"];

function Field({ form, onChange, label, name, type = "text", placeholder = "", ...props }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-slate-700">
        {label}
      </span>
      <input
        type={type}
        name={name}
        value={form[name] ?? ""}
        onChange={onChange}
        placeholder={placeholder}
        {...props}
        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
      />
    </label>
  );
}

function TextArea({ form, onChange, label, name, placeholder = "" }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-slate-700">
        {label}
      </span>
      <textarea
        name={name}
        value={form[name] ?? ""}
        onChange={onChange}
        placeholder={placeholder}
        rows={3}
        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
      />
    </label>
  );
}

function toFormData(country) {
  return {
    ...EMPTY_FORM,
    ...country,
    popularCourses: (country.popularCourses || []).join(", "),
    tags: (country.tags || []).join(", "),
    visas: (country.visas || []).join(", "),
  };
}

function toApiData(form) {
  return {
    ...form,
    name: form.name.trim(),
    code: form.code.trim().toUpperCase(),
    flag: form.flag.trim() || "ðŸŒ",
    region: form.region.trim(),
    image: form.image.trim(),
    description: form.description.trim(),
    tuitionMin: Number(form.tuitionMin) || 0,
    tuitionMax: Number(form.tuitionMax) || 0,
    tuitionCurrency: form.tuitionCurrency.trim().toUpperCase(),
    visaFee: form.visaFee.trim(),
    processingTime: form.processingTime.trim(),
    postStudyWork: form.postStudyWork.trim(),
    costOfLiving: form.costOfLiving.trim(),
    prPathway: form.prPathway.trim(),
    popularCourses: form.popularCourses
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    approval: Number(form.approval) || 0,
    universities: Number(form.universities) || 0,
    scholarships: Number(form.scholarships) || 0,
    tags: form.tags
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    visas: form.visas
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    seoTitle: form.seoTitle.trim(),
    seoDescription: form.seoDescription.trim(),
  };
}

export default function CountryComparison() {
  const [countries, setCountries] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [previewCountry, setPreviewCountry] = useState(null);
  const closePreview = () => setPreviewCountry(null);
  const previewDialogRef = useDialogFocus(Boolean(previewCountry), closePreview);

  const loadCountries = async () => {
    try {
      const response = await fetch(`${API_URL}/admin/all`, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to load countries.");
      }

      setCountries(data.countries || []);
      setError("");
    } catch (err) {
      setError(err.message || "Unable to connect to the backend.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetch(`${API_URL}/admin/all`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.message || "Failed to load countries.");
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setCountries(data.countries || []);
        setError("");
      })
      .catch((err) => {
        if (active && err.name !== "AbortError") {
          setError(err.message || "Unable to connect to the backend.");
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

  function refreshCountries() {
    setLoading(true);
    setError("");
    loadCountries();
  }

  const filteredCountries = useMemo(() => {
    const term = search.trim().toLowerCase();

    return countries.filter((country) => {
      const matchesSearch =
        country.name?.toLowerCase().includes(term) ||
        country.code?.toLowerCase().includes(term) ||
        country.region?.toLowerCase().includes(term);

      const matchesStatus =
        statusFilter === "ALL" || country.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [countries, search, statusFilter]);

  const counts = useMemo(
    () => ({
      total: countries.length,
      active: countries.filter((c) => c.status === "ACTIVE").length,
      inactive: countries.filter((c) => c.status === "INACTIVE").length,
      pending: countries.filter((c) => c.status === "PENDING").length,
    }),
    [countries]
  );

  const openAddModal = () => {
    setForm({ ...EMPTY_FORM });
    setEditingId(null);
    setError("");
    setSuccess("");
    setModalOpen(true);
  };

  const openEditModal = (country) => {
    setForm(toFormData(country));
    setEditingId(country.id);
    setError("");
    setSuccess("");
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
  };
  const editDialogRef = useDialogFocus(modalOpen, closeModal);

  const updateField = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const saveCountry = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!form.name.trim() || !form.code.trim() || !form.region.trim()) {
      setError("Country name, country code and region are required.");
      return;
    }

    if (Number(form.tuitionMin) > Number(form.tuitionMax)) {
      setError("Minimum tuition cannot exceed maximum tuition.");
      return;
    }

    if (Number(form.approval) < 0 || Number(form.approval) > 100) {
      setError("Approval rate must be between 0 and 100.");
      return;
    }

    try {
      setSaving(true);

      const url = editingId
        ? `${API_URL}/${editingId}`
        : API_URL;

      const response = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        credentials: "include",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(toApiData(form)),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to save country.");
      }

      setSuccess(
        editingId
          ? "Country updated successfully."
          : "Country added successfully."
      );

      await loadCountries();
      setModalOpen(false);
      setEditingId(null);
      setForm({ ...EMPTY_FORM });
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (country, status) => {
    try {
      setError("");
      setSuccess("");

      const response = await fetch(
        `${API_URL}/${country.id}/status`,
        {
          method: "PATCH",
          credentials: "include",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to change status.");
      }

      setSuccess(`${country.name} status updated to ${status}.`);
      await loadCountries();
    } catch (err) {
      setError(err.message || "Unable to update status.");
    }
  };

  const deactivateCountry = async (country) => {
    const confirmed = window.confirm(
      `Deactivate ${country.name}? It will no longer appear in the public country comparison.`
    );

    if (!confirmed) return;

    try {
      setError("");
      setSuccess("");

      const response = await fetch(`${API_URL}/${country.id}`, {
        method: "DELETE",
        credentials: "include",
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to deactivate country.");
      }

      setSuccess(`${country.name} has been deactivated.`);
      await loadCountries();
    } catch (err) {
      setError(err.message || "Unable to deactivate country.");
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F7F4] p-4 sm:p-7">
      <div className="mx-auto max-w-7xl">

        {/* Page heading */}
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">FuturePath / Admin</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              Country Comparison Management
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Manage the information displayed on the public comparison page.
            </p>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900"
          >
            <Plus size={18} />
            Add Country
          </button>
        </div>

        {/* Messages */}
        {error && (
          <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>
              <X size={18} />
            </button>
          </div>
        )}

        {success && (
          <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <span>{success}</span>
            <button type="button" onClick={() => setSuccess("")}>
              <X size={18} />
            </button>
          </div>
        )}

        {/* Summary cards */}
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            ["TOTAL COUNTRIES", counts.total, "bg-white"],
            ["ACTIVE COUNTRIES", counts.active, "bg-emerald-50"],
            ["PENDING", counts.pending, "bg-amber-50"],
            ["INACTIVE", counts.inactive, "bg-slate-100"],
          ].map(([label, value, background]) => (
            <div
              key={label}
              className={`rounded-2xl border border-slate-200 p-5 shadow-sm ${background}`}
            >
              <p className="text-xs font-bold tracking-wide text-slate-500">
                {label}
              </p>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {value}
              </p>
            </div>
          ))}
        </div>

        {/* Country list */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
            <div>
              <h2 className="font-bold text-slate-900">
                Manage comparison countries
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Changes here update the country information available to users.
              </p>
            </div>

            <button
              type="button"
              onClick={refreshCountries}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw size={15} />
              Refresh
            </button>
          </div>

          {/* Filters */}
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row">
            <div className="relative flex-1">
              <Search
                size={17}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search country name or code..."
                className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none"
            >
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active</option>
              <option value="PENDING">Pending</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>

          {loading ? (
            <div className="py-16 text-center text-sm text-slate-500">
              <RefreshCw className="mx-auto mb-3 animate-spin" />
              Loading countries...
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[950px] text-left">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-4">Country</th>
                    <th className="px-5 py-4">Region</th>
                    <th className="px-5 py-4">Tuition</th>
                    <th className="px-5 py-4">Visa Fee</th>
                    <th className="px-5 py-4">Universities</th>
                    <th className="px-5 py-4">Status</th>
                    <th className="px-5 py-4">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredCountries.map((country) => (
                    <tr
                      key={country.id}
                      className="border-t border-slate-100 hover:bg-slate-50"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          {country.image ? (
                            <img
                              src={country.image}
                              alt={country.name}
                              className="h-11 w-14 rounded-lg object-cover"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                          ) : (
                            <span className="flex h-11 w-14 items-center justify-center rounded-lg bg-emerald-50 text-2xl">
                              {country.flag || "ðŸŒ"}
                            </span>
                          )}

                          <div>
                            <p className="font-bold text-slate-900">
                              {country.name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {country.code}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-4 text-sm text-slate-600">
                        {country.region}
                      </td>

                      <td className="px-5 py-4 text-sm text-slate-600">
                        {country.tuitionCurrency}{" "}
                        {Number(country.tuitionMin || 0).toLocaleString()}
                        {" â€“ "}
                        {Number(country.tuitionMax || 0).toLocaleString()}
                      </td>

                      <td className="px-5 py-4 text-sm text-slate-600">
                        {country.visaFee || "Not specified"}
                      </td>

                      <td className="px-5 py-4 text-sm text-slate-600">
                        {country.universities ?? 0}
                      </td>

                      <td className="px-5 py-4">
                        <select
                          value={country.status}
                          onChange={(e) =>
                            changeStatus(country, e.target.value)
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold"
                        >
                          {STATUS_OPTIONS.map((status) => (
                            <option key={status} value={status}>
                              {status}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewCountry(country)}
                            title="View details"
                            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
                          >
                            <Eye size={17} />
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(country)}
                            title="Edit country"
                            className="rounded-lg p-2 text-emerald-700 hover:bg-emerald-50"
                          >
                            <Pencil size={17} />
                          </button>

                          {country.status !== "INACTIVE" && (
                            <button
                              type="button"
                              onClick={() => deactivateCountry(country)}
                              title="Deactivate country"
                              className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 size={17} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {filteredCountries.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-5 py-14 text-center text-sm text-slate-500"
                      >
                        No countries found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div className="border-t border-slate-100 px-5 py-4 text-sm text-slate-500">
            Showing {filteredCountries.length} of {countries.length} countries
          </div>
        </section>
      </div>

      {/* Add / Edit modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
          <div ref={editDialogRef} role="dialog" aria-modal="true" aria-labelledby="country-comparison-editor-title" tabIndex={-1} className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 p-5">
              <div>
                <h2 id="country-comparison-editor-title" className="text-xl font-bold text-slate-900">
                  {editingId ? "Edit Country" : "Add Country"}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Enter the information used by the public comparison page.
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                aria-label="Close country editor"
                className="flex min-h-11 min-w-11 items-center justify-center rounded-full p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"
              >
                <X size={21} />
              </button>
            </div>

            <form
              onSubmit={saveCountry}
              className="flex-1 space-y-7 overflow-y-auto p-5"
            >
              {/* Basic details */}
              <section>
                <h3 className="mb-4 font-bold text-emerald-800">
                  Basic country information
                </h3>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field form={form} onChange={updateField} label="Country name *" name="name" placeholder="Australia" />
                  <Field form={form} onChange={updateField} label="Country code *" name="code" placeholder="AU" maxLength={3} />
                  <Field form={form} onChange={updateField} label="Flag emoji" name="flag" placeholder="ðŸ‡¦ðŸ‡º" />

                  <label className="block">
                    <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Region *
                    </span>
                    <select
                      name="region"
                      value={form.region}
                      onChange={updateField}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
                    >
                      <option>Asia Pacific</option>
                      <option>Europe</option>
                      <option>North America</option>
                      <option>South America</option>
                      <option>Middle East</option>
                      <option>Africa</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Status
                    </span>
                    <select
                      name="status"
                      value={form.status}
                      onChange={updateField}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
                    >
                      {STATUS_OPTIONS.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </label>

                  <Field
                    form={form}
                    onChange={updateField}
                    label="Country image URL / asset path"
                    name="image"
                    placeholder="/assets/countries/australia.jpg"
                  />
                </div>

                {form.image && (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="mb-2 text-xs font-semibold text-slate-500">
                      IMAGE PREVIEW
                    </p>
                    <img
                      src={form.image}
                      alt="Country preview"
                      className="h-36 w-full rounded-lg object-cover"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  </div>
                )}

                <div className="mt-4">
                  <TextArea
                    form={form}
                    onChange={updateField}
                    label="Country description"
                    name="description"
                    placeholder="Describe this destination..."
                  />
                </div>
              </section>

              {/* Tuition */}
              <section>
                <h3 className="mb-4 font-bold text-emerald-800">
                  Tuition and education
                </h3>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field form={form} onChange={updateField} label="Minimum tuition" name="tuitionMin" type="number" min="0" />
                  <Field form={form} onChange={updateField} label="Maximum tuition" name="tuitionMax" type="number" min="0" />
                  <Field form={form} onChange={updateField} label="Tuition currency" name="tuitionCurrency" placeholder="AUD" />
                  <Field form={form} onChange={updateField} label="Universities listed" name="universities" type="number" min="0" />
                  <Field form={form} onChange={updateField} label="Scholarships available" name="scholarships" type="number" min="0" />
                  <Field form={form} onChange={updateField} label="Popular courses (comma separated)" name="popularCourses" placeholder="IT, Nursing, Business" />
                </div>
              </section>

              {/* Visa details */}
              <section>
                <h3 className="mb-4 font-bold text-emerald-800">
                  Visa and immigration
                </h3>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field form={form} onChange={updateField} label="Visa fee" name="visaFee" placeholder="AUD 710" />
                  <Field form={form} onChange={updateField} label="Processing time" name="processingTime" placeholder="4â€“8 weeks" />
                  <Field form={form} onChange={updateField} label="Post-study work" name="postStudyWork" placeholder="2â€“6 years" />
                  <Field form={form} onChange={updateField} label="PR pathway" name="prPathway" placeholder="Structured" />
                  <Field form={form} onChange={updateField} label="Available visa types (comma separated)" name="visas" placeholder="Student, Work, Visit" />
                  <Field form={form} onChange={updateField} label="Cost of living" name="costOfLiving" placeholder="High / Moderate / Low" />
                </div>
              </section>

              {/* Other details */}
              <section>
                <h3 className="mb-4 font-bold text-emerald-800">
                  Other information
                </h3>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field form={form} onChange={updateField} label="Approval rate (%)" name="approval" type="number" min="0" max="100" />
                  <Field form={form} onChange={updateField} label="Tags (comma separated)" name="tags" placeholder="Work rights, Post-study visa" />
                  <Field form={form} onChange={updateField} label="SEO title" name="seoTitle" />
                  <TextArea form={form} onChange={updateField} label="SEO description" name="seoDescription" />
                </div>
              </section>

              {error && (
                <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-5">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  <Save size={17} />
                  {saving
                    ? "Saving..."
                    : editingId
                      ? "Update Country"
                      : "Save Country"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View details modal */}
      {previewCountry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div ref={previewDialogRef} role="dialog" aria-modal="true" aria-labelledby="country-comparison-preview-title" tabIndex={-1} className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 id="country-comparison-preview-title" className="text-xl font-bold text-slate-900">
                Country details
              </h2>
              <button
                type="button"
                onClick={closePreview}
                aria-label="Close country details"
                className="flex min-h-11 min-w-11 items-center justify-center rounded-full p-2 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"
              >
                <X size={20} />
              </button>
            </div>

            {previewCountry.image && (
              <img
                src={previewCountry.image}
                alt={previewCountry.name}
                className="mb-4 h-48 w-full rounded-xl object-cover"
              />
            )}

            <h3 className="text-2xl font-bold text-slate-900">
              {previewCountry.flag} {previewCountry.name}
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              {previewCountry.code} Â· {previewCountry.region}
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3">
              {[
                ["Tuition", `${previewCountry.tuitionCurrency} ${previewCountry.tuitionMin} â€“ ${previewCountry.tuitionMax}`],
                ["Visa fee", previewCountry.visaFee],
                ["Processing time", previewCountry.processingTime],
                ["Post-study work", previewCountry.postStudyWork],
                ["Cost of living", previewCountry.costOfLiving],
                ["PR pathway", previewCountry.prPathway],
                ["Universities", previewCountry.universities],
                ["Scholarships", previewCountry.scholarships],
                ["Approval", `${previewCountry.approval}%`],
                ["Status", previewCountry.status],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">{label}</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {value || "Not specified"}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-4 rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Popular courses</p>
              <p className="mt-1 text-sm text-slate-800">
                {(previewCountry.popularCourses || []).join(", ") || "Not specified"}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setPreviewCountry(null);
                openEditModal(previewCountry);
              }}
              className="mt-5 w-full rounded-xl bg-emerald-800 py-3 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              Edit Country
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
