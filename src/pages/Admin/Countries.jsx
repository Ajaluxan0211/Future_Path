
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Globe2,
  Clock3,
  GraduationCap,
  Award,
  Plus,
  Search,
  SlidersHorizontal,
  Eye,
  Pencil,
  X,
  Save,
  Image as ImageIcon,
} from "lucide-react";
import API_BASE_URL from "../../config/api";
import useDialogFocus from "../../hooks/useDialogFocus";

// Local country images (stored in src/assets/countries/)
import australiaImage from "../../assets/countries/australia.jpg";
import canadaImage from "../../assets/countries/canada.jpg";
import franceImage from "../../assets/countries/france.jpg";
import germanyImage from "../../assets/countries/germany.jpg";
import newZealandImage from "../../assets/countries/new_zealand.jpg";
import singaporeImage from "../../assets/countries/singapore.jpg";
import thailandImage from "../../assets/countries/thailand.jpg";
import ukImage from "../../assets/countries/uk.jpg";
import usaImage from "../../assets/countries/usa.jpg";
import malaysiaImage from "../../assets/countries/malaysia.jpg";
import netharlandsImage from "../../assets/countries/netherlands.jpg";
import japanImage from "../../assets/countries/japan.jpg";
import irelandImage from "../../assets/countries/ireland.jpg";
import americaImage from "../../assets/countries/america.jpg";

const API_URL = `${API_BASE_URL}/api/countries`;

const REGIONS = [
  "Asia Pacific",
  "North America",
  "Europe",
  "Middle East",
  "Africa",
  "South America",
];

const STATUSES = [
  { label: "Active", value: "ACTIVE" },
  { label: "Pending Review", value: "PENDING" },
  { label: "Inactive", value: "INACTIVE" },
];

const VISA_TYPES = ["Student", "Work", "Visit", "PR"];

const COUNTRY_IMAGE_ASSETS = {
  australia: australiaImage,
  canada: canadaImage,
  france: franceImage,
  germany: germanyImage,
  new_zealand: newZealandImage,
  singapore: singaporeImage,
  thailand: thailandImage,
  uk: ukImage,
  usa: usaImage,
  malaysia: malaysiaImage,
  netherlands: netharlandsImage,
  japan: japanImage,
  ireland: irelandImage,
  america: americaImage,
};

function resolveCountryImage(image, countryName = "") {
  const value = String(image || "").trim();
  const filename = value.split(/[\\/]/).pop() || "";
  const assetKey = filename.replace(/\.[^.]+$/, "").toLowerCase();

  if (COUNTRY_IMAGE_ASSETS[assetKey]) {
    return COUNTRY_IMAGE_ASSETS[assetKey];
  }

  const nameKey = String(countryName)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

  const aliases = {
    united_kingdom: "uk",
    great_britain: "uk",
    america: "usa",
    united_states: "usa",
  };

  const key = aliases[nameKey] || nameKey;
  if (COUNTRY_IMAGE_ASSETS[key]) {
    return COUNTRY_IMAGE_ASSETS[key];
  }

  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  return "";
}

const EMPTY_COUNTRY = {
  name: "",
  code: "",
  flag: "ðŸŒ",
  region: "Asia Pacific",
  image: "",
  description: "",
  tuitionCurrency: "AUD",
  tuitionMin: 0,
  tuitionMax: 0,
  approval: 0,
  universities: 0,
  scholarships: 0,
  tags: [],
  visas: ["Student"],
  status: "ACTIVE",
  seoTitle: "",
  seoDescription: "",
};

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100";

function getStatusLabel(status) {
  return STATUSES.find((item) => item.value === status)?.label || status;
}

function getStatusStyle(status) {
  if (status === "ACTIVE") {
    return "bg-emerald-100 text-emerald-800";
  }

  if (status === "INACTIVE") {
    return "bg-slate-200 text-slate-700";
  }

  return "bg-amber-100 text-amber-900";
}

export default function Countries() {
  const [countries, setCountries] = useState([]);

  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("All Regions");
  const [status, setStatus] = useState("All Status");
  const [sort, setSort] = useState("Name A-Z");

  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY_COUNTRY);

  const [panelOpen, setPanelOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);

  const [imageError, setImageError] = useState(false);
  const closePanel = () => setPanelOpen(false);
  const panelDialogRef = useDialogFocus(panelOpen, closePanel);

  // ==========================================
  // LOAD COUNTRIES FROM BACKEND
  // GET /api/countries/admin/all
  // ==========================================

  const loadCountries = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/admin/all`, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Could not load countries."
        );
      }

      setCountries(data.countries || []);
      setNotice("");
      setNoticeError(false);
    } catch (error) {
      setNotice(error.message || "Could not load countries.");
      setNoticeError(true);
    } finally {
      setLoading(false);
    }
  }, []);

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
          throw new Error(data.message || "Could not load countries.");
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setCountries(data.countries || []);
        setNotice("");
        setNoticeError(false);
      })
      .catch((error) => {
        if (active && error.name !== "AbortError") {
          setNotice(error.message || "Could not load countries.");
          setNoticeError(true);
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

  // ==========================================
  // FILTER AND SORT COUNTRIES
  // ==========================================

  const filteredCountries = useMemo(() => {
    const result = countries.filter((country) => {
      const searchableText = [
        country.name,
        country.code,
        country.region,
        country.description,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch = searchableText.includes(
        search.trim().toLowerCase()
      );

      const matchesRegion =
        region === "All Regions" ||
        country.region === region;

      const matchesStatus =
        status === "All Status" ||
        country.status === status;

      return matchesSearch && matchesRegion && matchesStatus;
    });

    result.sort((a, b) => {
      if (sort === "Name Z-A") {
        return b.name.localeCompare(a.name);
      }

      if (sort === "Universities: High-Low") {
        return Number(b.universities || 0) -
          Number(a.universities || 0);
      }

      if (sort === "Scholarships: High-Low") {
        return Number(b.scholarships || 0) -
          Number(a.scholarships || 0);
      }

      return a.name.localeCompare(b.name);
    });

    return result;
  }, [countries, search, region, status, sort]);

  // ==========================================
  // DASHBOARD STATISTICS
  // ==========================================

  const stats = [
    {
      label: "ACTIVE COUNTRIES",
      value: countries.filter(
        (country) => country.status === "ACTIVE"
      ).length,
      note: "Countries visible to visitors",
      icon: Globe2,
      color: "text-emerald-800",
      iconStyle: "bg-emerald-100 text-emerald-800",
    },
    {
      label: "PENDING REVIEW",
      value: countries.filter(
        (country) => country.status === "PENDING"
      ).length,
      note: "Awaiting admin review",
      icon: Clock3,
      color: "text-red-900",
      iconStyle: "bg-red-100 text-red-700",
    },
    {
      label: "UNIVERSITIES LISTED",
      value: countries.reduce(
        (sum, country) =>
          sum + Number(country.universities || 0),
        0
      ),
      note: "University listings",
      icon: GraduationCap,
      color: "text-slate-900",
      iconStyle: "bg-blue-100 text-blue-800",
    },
    {
      label: "SCHOLARSHIPS AVAILABLE",
      value: countries.reduce(
        (sum, country) =>
          sum + Number(country.scholarships || 0),
        0
      ),
      note: "Scholarship listings",
      icon: Award,
      color: "text-emerald-800",
      iconStyle: "bg-emerald-100 text-emerald-800",
    },
  ];

  // ==========================================
  // OPEN EDIT COUNTRY PANEL
  // ==========================================

  function openEditor(country) {
    setSelected(country);

    setForm({
      ...EMPTY_COUNTRY,
      ...country,
      image: country.image || "",
      tags: [...(country.tags || [])],
      visas: [...(country.visas || [])],
    });

    setImageError(false);
    setNotice("");
    setNoticeError(false);
    setPanelOpen(true);
  }

  // ==========================================
  // OPEN ADD COUNTRY PANEL
  // ==========================================

  function addCountry() {
    setSelected(null);

    setForm({
      ...EMPTY_COUNTRY,
      tags: [],
      visas: ["Student"],
    });

    setImageError(false);
    setNotice("");
    setNoticeError(false);
    setPanelOpen(true);
  }

  // ==========================================
  // SAVE COUNTRY
  // POST /api/countries
  // PATCH /api/countries/:id
  // ==========================================

  async function saveCountry(event) {
    event.preventDefault();

    setNotice("");
    setNoticeError(false);

    if (!form.name.trim() || !form.code.trim()) {
      setNotice("Country name and country code are required.");
      setNoticeError(true);
      return;
    }

    if (
      form.approval < 0 ||
      form.approval > 100
    ) {
      setNotice("Approval must be between 0 and 100.");
      setNoticeError(true);
      return;
    }

    if (
      Number(form.tuitionMin) > Number(form.tuitionMax)
    ) {
      setNotice("Minimum tuition cannot exceed maximum tuition.");
      setNoticeError(true);
      return;
    }

    const payload = {
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      flag: form.flag.trim() || "ðŸŒ",
      region: form.region,
      image: form.image.trim(),
      description: form.description.trim(),
      tuitionCurrency: form.tuitionCurrency.trim(),
      tuitionMin: Number(form.tuitionMin),
      tuitionMax: Number(form.tuitionMax),
      approval: Number(form.approval),
      universities: Number(form.universities),
      scholarships: Number(form.scholarships),
      tags: form.tags,
      visas: form.visas,
      status: form.status,
      seoTitle: form.seoTitle.trim(),
      seoDescription: form.seoDescription.trim(),
    };

    try {
      setSaving(true);

      const url = selected
        ? `${API_URL}/${selected.id}`
        : API_URL;

      const response = await fetch(url, {
        method: selected ? "PATCH" : "POST",
        credentials: "include",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Could not save country."
        );
      }

      setLoading(true);
      await loadCountries();

      setPanelOpen(false);
      setNotice(data.message || "Country saved successfully.");
      setNoticeError(false);
    } catch (error) {
      setNotice(error.message || "Could not save country.");
      setNoticeError(true);
    } finally {
      setSaving(false);
    }
  }

  // ==========================================
  // CHANGE COUNTRY STATUS
  // PATCH /api/countries/:id/status
  // ==========================================

  async function changeStatus(country, nextStatus) {
    try {
      const response = await fetch(
        `${API_URL}/${country.id}/status`,
        {
          method: "PATCH",
          credentials: "include",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status: nextStatus,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Could not update country status."
        );
      }

      setLoading(true);
      await loadCountries();

      setNotice(
        `${country.name} status changed to ${getStatusLabel(nextStatus)}.`
      );
      setNoticeError(false);
    } catch (error) {
      setNotice(error.message || "Could not update status.");
      setNoticeError(true);
    }
  }

  // ==========================================
  // TOGGLE VISA AND TAG VALUES
  // ==========================================

  function toggleArrayValue(field, value) {
    setForm((current) => ({
      ...current,
      [field]: current[field].includes(value)
        ? current[field].filter((item) => item !== value)
        : [...current[field], value],
    }));
  }

  // ==========================================
  // PAGE UI
  // ==========================================

  return (
    <div className="min-w-0 text-slate-900">

      {/* HEADER */}

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
            <Globe2 size={22} />
          </span>

          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Countries
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Manage destination countries, visa data, and public country information.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={addCountry}
          className="inline-flex items-center gap-2 rounded-xl bg-[#075C3B] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#06482F]"
        >
          <Plus size={17} />
          Add Country
        </button>
      </div>

      {/* NOTIFICATIONS */}

      {notice && (
        <div
          role="status"
          className={`mb-4 rounded-xl p-3 text-sm ${
            noticeError
              ? "bg-red-50 text-red-700"
              : "bg-emerald-50 text-emerald-800"
          }`}
        >
          {notice}
        </div>
      )}

      {/* STATISTICS */}

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((item) => {
          const Icon = item.icon;

          return (
            <div
              key={item.label}
              className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold tracking-wider text-slate-600">
                  {item.label}
                </p>

                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${item.iconStyle}`}
                >
                  <Icon size={20} />
                </span>
              </div>

              <p className={`mt-1 text-3xl font-bold ${item.color}`}>
                {item.value.toLocaleString()}
              </p>

              <p className="mt-2 text-xs text-slate-600">
                {item.note}
              </p>
            </div>
          );
        })}
      </div>

      {/* COUNTRY TABLE */}

      <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">

        {/* FILTERS */}

        <div className="flex flex-col gap-3 border-b border-slate-100 p-3 lg:flex-row lg:items-center">

          <label className="relative min-w-0 flex-1">
            <Search
              size={17}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
            />

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search country name, code, or keyword..."
              className={`${inputClass} pl-9`}
            />
          </label>

          <select
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className={`${inputClass} lg:w-40`}
          >
            <option value="All Regions">All Regions</option>

            {REGIONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className={`${inputClass} lg:w-36`}
          >
            <option value="All Status">All Status</option>

            {STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className={`${inputClass} lg:w-48`}
          >
            <option>Name A-Z</option>
            <option>Name Z-A</option>
            <option>Universities: High-Low</option>
            <option>Scholarships: High-Low</option>
          </select>

          <button
            type="button"
            title="Reset filters"
            onClick={() => {
              setSearch("");
              setRegion("All Regions");
              setStatus("All Status");
              setSort("Name A-Z");
            }}
            className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-700 hover:bg-emerald-50"
          >
            <SlidersHorizontal size={18} />
          </button>
        </div>

        {/* TABLE */}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-indigo-50/80 text-[10px] font-bold uppercase tracking-wider text-slate-700">
              <tr>
                <th className="px-4 py-3">Flag & Country</th>
                <th className="px-3 py-3">Region</th>
                <th className="px-3 py-3">Universities</th>
                <th className="px-3 py-3">Scholarships</th>
                <th className="px-3 py-3">Visa Types</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">

              {loading && (
                <tr>
                  <td
                    colSpan="7"
                    className="px-4 py-12 text-center text-slate-500"
                  >
                    Loading countries...
                  </td>
                </tr>
              )}

              {!loading &&
                filteredCountries.map((country) => (
                  <tr
                    key={country.id}
                    className="transition hover:bg-emerald-50/50"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {resolveCountryImage(country.image, country.name) ? (
                          <img
                            src={resolveCountryImage(country.image, country.name)}
                            alt={country.name}
                            className="h-11 w-14 rounded-lg border border-slate-200 object-cover"
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                        ) : (
                          <span className="flex h-11 w-14 items-center justify-center rounded-lg bg-emerald-50 text-xl">
                            {country.flag || "ðŸŒ"}
                          </span>
                        )}

                        <div>
                          <p className="font-semibold">
                            {country.name}
                          </p>

                          <p className="mt-0.5 text-xs text-slate-500">
                            {country.code} â€¢ {country.region}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-3 text-slate-700">
                      {country.region}
                    </td>

                    <td className="px-3 py-3 font-medium">
                      {Number(country.universities || 0)}
                      <span className="text-xs text-slate-500">
                        {" "}unis
                      </span>
                    </td>

                    <td className="px-3 py-3 font-semibold text-emerald-800">
                      {Number(country.scholarships || 0)}
                      <span className="text-xs font-normal text-slate-500">
                        {" "}prog
                      </span>
                    </td>

                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {(country.visas || []).map((visa) => (
                          <span
                            key={visa}
                            className="rounded-full bg-blue-50 px-2 py-1 text-[10px] text-blue-900"
                          >
                            {visa}
                          </span>
                        ))}
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${getStatusStyle(country.status)}`}
                      >
                        â— {getStatusLabel(country.status)}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-3">

                        <button
                          type="button"
                          onClick={() => openEditor(country)}
                          className="font-semibold text-emerald-900 hover:underline"
                        >
                          <Pencil size={15} className="mr-1 inline" />
                          Edit
                        </button>

                        <button
                          type="button"
                          title="View country"
                          onClick={() => openEditor(country)}
                          className="text-slate-700 hover:text-emerald-800"
                        >
                          <Eye size={16} />
                        </button>

                        <select
                          aria-label={`Change ${country.name} status`}
                          value={country.status}
                          onChange={(e) =>
                            changeStatus(country, e.target.value)
                          }
                          className="max-w-32 rounded-lg border border-slate-200 px-2 py-1 text-xs"
                        >
                          {STATUSES.map((item) => (
                            <option
                              key={item.value}
                              value={item.value}
                            >
                              {item.label}
                            </option>
                          ))}
                        </select>

                      </div>
                    </td>
                  </tr>
                ))}

              {!loading && filteredCountries.length === 0 && (
                <tr>
                  <td
                    colSpan="7"
                    className="px-4 py-12 text-center text-slate-500"
                  >
                    No countries match your filters.
                  </td>
                </tr>
              )}

            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
          Showing {filteredCountries.length} of {countries.length} countries
        </div>
      </section>

      {/* ADD / EDIT COUNTRY SIDE PANEL */}

      {panelOpen && (
        <div className="fixed inset-0 z-[100] flex justify-end">

          <button
            type="button"
            aria-label="Close country editor"
            aria-hidden="true"
            tabIndex={-1}
            onClick={closePanel}
            className="absolute inset-0 bg-slate-950/30"
          />

          <aside ref={panelDialogRef} role="dialog" aria-modal="true" aria-labelledby="country-editor-title" tabIndex={-1} className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">

            {/* PANEL HEADER */}

            <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 id="country-editor-title" className="text-lg font-bold">
                  {selected ? "Edit Country" : "Add Country"}
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  {form.name || "New destination"}
                </p>
              </div>

              <button
                type="button"
                onClick={closePanel}
                aria-label="Close country editor"
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"
              >
                <X size={20} />
              </button>
            </div>

            {/* COUNTRY FORM */}

            <form
              onSubmit={saveCountry}
              className="flex-1 space-y-4 overflow-y-auto p-5"
            >

              {/* COUNTRY PREVIEW */}

              <div className="flex items-center gap-3">
                <span className="text-3xl">
                  {form.flag || "ðŸŒ"}
                </span>

                <div>
                  <p className="font-semibold">
                    {form.name || "New country"}
                  </p>

                  <span className="text-xs text-slate-500">
                    {form.code || "Country code"} Â· {getStatusLabel(form.status)}
                  </span>
                </div>
              </div>

              {/* NAME */}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Country name
                </label>

                <input
                  required
                  className={inputClass}
                  value={form.name}
                  onChange={(e) =>
                    setForm({ ...form, name: e.target.value })
                  }
                  placeholder="Australia"
                />
              </div>

              {/* CODE AND FLAG */}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Country code
                  </label>

                  <input
                    required
                    maxLength={3}
                    className={inputClass}
                    value={form.code}
                    onChange={(e) =>
                      setForm({ ...form, code: e.target.value })
                    }
                    placeholder="AU"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Flag emoji
                  </label>

                  <input
                    className={inputClass}
                    value={form.flag}
                    onChange={(e) =>
                      setForm({ ...form, flag: e.target.value })
                    }
                    placeholder="ðŸ‡¦ðŸ‡º"
                  />
                </div>
              </div>

              {/* REGION */}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Region
                </label>

                <select
                  className={inputClass}
                  value={form.region}
                  onChange={(e) =>
                    setForm({ ...form, region: e.target.value })
                  }
                >
                  {REGIONS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>

              {/* STATUS */}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Status
                </label>

                <select
                  className={inputClass}
                  value={form.status}
                  onChange={(e) =>
                    setForm({ ...form, status: e.target.value })
                  }
                >
                  {STATUSES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* COUNTRY IMAGE AND PREVIEW */}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Country image (asset filename or URL)
                </label>

                <input
                  type="text"
                  className={inputClass}
                  value={form.image || ""}
                  onChange={(e) => {
                    setForm({ ...form, image: e.target.value });
                    setImageError(false);
                  }}
                  placeholder="australia.jpg or https://example.com/australia.jpg"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Choose a filename from src/assets/countries, for example australia.jpg.
                </p>

                <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-emerald-50">
                  {resolveCountryImage(form.image, form.name) && !imageError ? (
                    <img
                      src={resolveCountryImage(form.image, form.name)}
                      alt={form.name || "Country preview"}
                      className="h-36 w-full object-cover"
                      onError={() => setImageError(true)}
                    />
                  ) : (
                    <div className="flex h-28 flex-col items-center justify-center gap-2 text-slate-500">
                      <ImageIcon size={26} />
                      <span className="text-xs">
                        {imageError
                          ? "Image could not be loaded"
                          : "Country image preview"}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* TUITION CURRENCY */}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Tuition currency
                </label>

                <input
                  className={inputClass}
                  value={form.tuitionCurrency || ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      tuitionCurrency: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="AUD"
                />
              </div>

              {/* TUITION RANGE */}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Minimum tuition
                  </label>

                  <input
                    type="number"
                    min="0"
                    className={inputClass}
                    value={form.tuitionMin ?? 0}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        tuitionMin: e.target.value,
                      })
                    }
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Maximum tuition
                  </label>

                  <input
                    type="number"
                    min="0"
                    className={inputClass}
                    value={form.tuitionMax ?? 0}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        tuitionMax: e.target.value,
                      })
                    }
                  />
                </div>
              </div>

              {/* UNIVERSITIES AND SCHOLARSHIPS */}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Universities
                  </label>

                  <input
                    type="number"
                    min="0"
                    className={inputClass}
                    value={form.universities ?? 0}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        universities: e.target.value,
                      })
                    }
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Scholarships
                  </label>

                  <input
                    type="number"
                    min="0"
                    className={inputClass}
                    value={form.scholarships ?? 0}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        scholarships: e.target.value,
                      })
                    }
                  />
                </div>
              </div>

              {/* APPROVAL */}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Approval percentage
                </label>

                <input
                  type="number"
                  min="0"
                  max="100"
                  className={inputClass}
                  value={form.approval ?? 0}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      approval: e.target.value,
                    })
                  }
                />
              </div>

              {/* TAGS */}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Tags (comma separated)
                </label>

                <input
                  className={inputClass}
                  value={(form.tags || []).join(", ")}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      tags: e.target.value
                        .split(",")
                        .map((item) => item.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Work rights, Post-study visa"
                />
              </div>

              {/* VISA TYPES */}

              <div>
                <p className="mb-2 text-xs font-semibold text-slate-600">
                  Available visa types
                </p>

                <div className="space-y-2">
                  {VISA_TYPES.map((visa) => (
                    <label
                      key={visa}
                      className="flex items-center gap-3 text-sm text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={(form.visas || []).includes(visa)}
                        onChange={() =>
                          toggleArrayValue("visas", visa)
                        }
                        className="accent-emerald-800"
                      />
                      {visa} Visa
                    </label>
                  ))}
                </div>
              </div>

              {/* DESCRIPTION */}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Country description
                </label>

                <textarea
                  rows={4}
                  className={inputClass}
                  value={form.description || ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      description: e.target.value,
                    })
                  }
                  placeholder="Write a country overview..."
                />
              </div>

              {/* SEO TITLE */}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  SEO title
                </label>

                <input
                  className={inputClass}
                  value={form.seoTitle || ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      seoTitle: e.target.value,
                    })
                  }
                />
              </div>

              {/* SEO DESCRIPTION */}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  SEO description
                </label>

                <textarea
                  rows={3}
                  className={inputClass}
                  value={form.seoDescription || ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      seoDescription: e.target.value,
                    })
                  }
                />
              </div>

              {/* FORM ERROR */}

              {notice && noticeError && (
                <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  {notice}
                </p>
              )}

              {/* SAVE */}

              <button
                type="submit"
                disabled={saving}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#064B31] px-4 py-3 text-sm font-semibold text-white hover:bg-[#043D28] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Save size={16} />
                {saving
                  ? "Saving..."
                  : selected
                    ? "Update Country"
                    : "Save Country"}
              </button>

            </form>

            {/* PANEL FOOTER */}

            <div className="border-t border-slate-100 p-4">
              <button
                type="button"
                onClick={closePanel}
                className="w-full rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-200"
              >
                Close
              </button>
            </div>

          </aside>
        </div>
      )}
    </div>
  );
}
