import { useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowRight, ArrowUpRight, Bike, BriefcaseBusiness, CalendarDays, CheckCircle2, CircleHelp, Clock3, Eye, EyeOff,
  CreditCard, ExternalLink, FileText, Filter, IndianRupee, Layers3, MapPin, PackageCheck,
  PackageOpen, Plus, Radio, RefreshCw, Search, Settings, ShieldCheck, ShoppingBag, Sparkles, Truck, Users, Wallet, X,
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { apiRequest } from "./api";

const currency = value => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const activeStatuses = ["Pickup pending", "Rider assigned", "In transit"];

function MetricCard({ title, value, icon: Icon, tone = "tone-orange", note }) {
  return <div className="metric-card">
    <div className="metric-top"><div className={`metric-icon ${tone}`}><Icon size={17} /></div><span className="metric-change"><ArrowUpRight size={13} />Live</span></div>
    <div className="metric-value">{value}</div><div className="metric-label">{title}</div><div className="metric-note">{note}</div>
  </div>;
}

function StatusPill({ status }) {
  return <span className={`status-pill status-${String(status || "").toLowerCase().replaceAll(" ", "-")}`}><i />{status || "Unknown"}</span>;
}

function RevenueChart({ orders, id = "liveRevenue" }) {
  const data = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(now);
      date.setDate(now.getDate() - (6 - index));
      const key = date.toLocaleDateString("en-CA");
      const sameDay = orders.filter(order => order.createdAt && new Date(order.createdAt).toLocaleDateString("en-CA") === key);
      return {
        day: date.toLocaleDateString("en-IN", { weekday: "short" }),
        revenue: sameDay.reduce((sum, order) => sum + Number(order.amount || 0), 0) / 1000,
        orders: sameDay.length,
      };
    });
  }, [orders]);
  return <div className="generic-chart">
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 3, left: -22, bottom: 0 }}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f47a35" stopOpacity={0.2} /><stop offset="100%" stopColor="#f47a35" stopOpacity={0} /></linearGradient></defs>
        <CartesianGrid stroke="#eef1f5" strokeDasharray="3 4" vertical={false} />
        <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "#98a2b3", fontSize: 11 }} />
        <YAxis axisLine={false} tickLine={false} tick={{ fill: "#98a2b3", fontSize: 10 }} tickFormatter={value => `₹${value}k`} />
        <Tooltip formatter={(value, name) => [name === "revenue" ? currency(value * 1000) : value, name === "revenue" ? "Order value" : "Orders"]} />
        <Area dataKey="revenue" stroke="#f47a35" fill={`url(#${id})`} />
      </AreaChart>
    </ResponsiveContainer>
  </div>;
}

function OrdersTable({ orders, onStatusChange, onCreate }) {
  return <div className="table-wrap"><table className="orders-table">
    <thead><tr><th>ORDER ID</th><th>CUSTOMER & ROUTE</th><th>TYPE</th><th>RIDER</th><th>AMOUNT</th><th>STATUS</th><th>CHANNEL</th></tr></thead>
    <tbody>{orders.map(order => <tr key={order.orderId}>
      <td><span className="order-link">{order.orderId}</span><span className="table-sub">{order.time || ""}</span></td>
      <td><b>{order.customer}</b><span className="table-sub route-cell"><MapPin size={11} />{order.route}</span></td>
      <td>{order.type}</td><td>{order.rider || "Unassigned"}</td><td className="amount-cell">{currency(order.amount)}</td>
      <td><button className="status-select" onClick={() => onStatusChange?.(order)}><StatusPill status={order.status} /></button></td>
      <td><span className={`channel-tag ${order.channel === "ONDC" ? "channel-ondc" : ""}`}>{order.channel || "Direct"}</span></td>
    </tr>)}{orders.length === 0 && <tr><td colSpan="7"><div className="empty-state"><PackageOpen size={24} /><b>No orders yet</b><span>New bookings will appear here.</span>{onCreate && <button className="btn-primary btn-small" onClick={onCreate}>Create delivery</button>}</div></td></tr>}</tbody>
  </table></div>;
}

function useOrderStatuses(orders) {
  const [records, setRecords] = useState(orders);
  const [notice, setNotice] = useState("");

  useEffect(() => setRecords(orders), [orders]);

  const changeStatus = async order => {
    const statuses = ["Pickup pending", "Rider assigned", "In transit", "Delivered", "Cancelled"];
    const currentIndex = statuses.indexOf(order.status);
    const next = statuses[(currentIndex + 1 + statuses.length) % statuses.length];
    setRecords(current => current.map(item => item.orderId === order.orderId ? { ...item, status: next } : item));
    setNotice("");
    try {
      await apiRequest(`/orders/${encodeURIComponent(order.orderId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
    } catch (error) {
      if (error.status) {
        setRecords(current => current.map(item => item.orderId === order.orderId ? order : item));
        setNotice(error.message);
        return;
      }
      setNotice("Demo mode: this order change is only kept in this view.");
    }
  };

  return { records, changeStatus, notice };
}

function Overview({ orders, riders, metrics, onStatusChange, onCreate, onNavigate }) {
  const revenue = orders.filter(order => order.status !== "Cancelled").reduce((sum, order) => sum + Number(order.amount || 0), 0);
  const availableRiders = riders.filter(rider => rider.status === "Available").length;
  const active = orders.filter(order => activeStatuses.includes(order.status)).length;
  const totalOrders = Math.max(Number(metrics?.totalOrders || 0), orders.length);
  const topRiders = [...riders].sort((a, b) => Number(b.deliveries || 0) - Number(a.deliveries || 0)).slice(0, 4);
  const deliveredValue = orders.filter(order => order.status === "Delivered").reduce((sum, order) => sum + Number(order.amount || 0), 0);
  return <>
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" />{new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date()).toUpperCase()}</div><h1>Delivery operations</h1><p>Live totals from the current order and rider records.</p></div><div className="heading-actions"><button className="btn-secondary" onClick={() => onNavigate("Orders")}><CalendarDays size={15} />View orders <ArrowRight size={13} /></button><button className="btn-primary" onClick={onCreate}>Create delivery</button></div></div>
    <div className="metrics-grid">
      <MetricCard title="Total orders" value={totalOrders} icon={PackageCheck} note="Records in the order database" />
      <MetricCard title="Active deliveries" value={active} icon={Truck} tone="tone-blue" note="Pickup pending, assigned or in transit" />
      <MetricCard title="Available riders" value={availableRiders} icon={Bike} tone="tone-green" note={`Of ${riders.length} rider records`} />
      <MetricCard title="Order value" value={currency(revenue)} icon={IndianRupee} tone="tone-purple" note="Excludes cancelled orders" />
    </div>
    <div className="dashboard-grid">
      <section className="panel map-panel"><div className="panel-head"><div><h2>Fleet availability</h2><p>Current status from rider records</p></div><button className="link-button" onClick={() => onNavigate("Riders")}>Rider directory <ArrowRight size={14} /></button></div>
        <div className="health-list"><div><span className="health-icon health-green"><Bike size={16} /></span><span><b>Available</b><small>Ready to receive deliveries</small></span><b>{availableRiders}</b></div><div><span className="health-icon health-orange"><Truck size={16} /></span><span><b>On delivery</b><small>Currently assigned to active work</small></span><b>{riders.filter(rider => rider.status === "On delivery").length}</b></div><div><span className="health-icon health-blue"><Radio size={16} /></span><span><b>Offline</b><small>Not accepting assignments</small></span><b>{riders.filter(rider => rider.status === "Offline").length}</b></div></div>
      </section>
      <section className="panel performance-panel"><div className="panel-head"><div><h2>Order activity</h2><p>Order value created in the last seven days</p></div></div><div className="chart-summary"><div><span>Order value</span><b>{currency(revenue)}</b></div></div><RevenueChart orders={orders} /></section>
    </div>
    <section className="panel orders-panel"><div className="panel-head orders-head"><div><h2>Recent deliveries <span className="count-badge">{orders.length}</span></h2><p>Latest records from the API.</p></div><button className="link-button" onClick={() => onNavigate("Orders")}>View all <ArrowRight size={14} /></button></div><OrdersTable orders={orders.slice(0, 5)} onStatusChange={onStatusChange} onCreate={onCreate} /></section>
    <div className="bottom-grid"><section className="panel rider-performance"><div className="panel-head"><div><h2>Rider performance</h2><p>Sorted by recorded completed deliveries</p></div></div><div className="rider-list">{topRiders.map((rider, index) => <div className="rider-row" key={rider.code}><span className="rider-rank">0{index + 1}</span><div className="rider-avatar">{rider.initials || rider.name?.slice(0, 2).toUpperCase()}</div><div className="rider-detail"><b>{rider.name}</b><span>{rider.area}</span></div><div className="rider-stats"><b>★ {Number(rider.rating || 0).toFixed(1)}</b><span>{rider.deliveries || 0} deliveries</span></div></div>)}{topRiders.length === 0 && <div className="empty-state">No rider records yet.</div>}</div></section>
      <section className="panel settlement-card"><div className="panel-head"><div><h2>Delivered order value</h2><p>Based on completed order records</p></div><div className="settle-icon"><Wallet size={17} /></div></div><div className="settlement-total"><span>Delivered orders</span><b>{currency(deliveredValue)}</b><span className="settlement-meta"><span className="orange-dot" />{orders.filter(order => order.status === "Delivered").length} completed orders</span></div></section></div>
  </>;
}

function RidersPage({ riders, onNavigate }) {
  const [records, setRecords] = useState(riders);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All riders");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", area: "", vehicle: "Two-wheeler" });
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => setRecords(riders), [riders]);

  const available = records.filter(rider => rider.status === "Available").length;
  const onDelivery = records.filter(rider => rider.status === "On delivery").length;
  const averageRating = records.length ? (records.reduce((sum, rider) => sum + Number(rider.rating || 0), 0) / records.length).toFixed(2) : "—";
  const visibleRiders = records.filter(rider => {
    const matchesQuery = `${rider.name} ${rider.code} ${rider.area} ${rider.phone}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (filter === "All riders" || rider.status === filter);
  });

  const updateStatus = async (rider, status) => {
    setRecords(current => current.map(item => item.code === rider.code ? { ...item, status } : item));
    setNotice("");
    try {
      await apiRequest(`/riders/${encodeURIComponent(rider.code)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(`${rider.name} is now ${status}.`);
    } catch (error) {
      if (error.status) {
        setRecords(current => current.map(item => item.code === rider.code ? rider : item));
        setNotice(error.message);
        return;
      }
      setNotice("Demo mode: availability is only updated in this page.");
    }
  };

  const createRider = async event => {
    event.preventDefault();
    setSaving(true);
    setNotice("");
    try {
      const rider = await apiRequest("/riders", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setRecords(current => [rider, ...current]);
      setForm({ name: "", phone: "", area: "", vehicle: "Two-wheeler" });
      setModalOpen(false);
      setNotice(`${rider.name} was added to the rider directory.`);
    } catch (error) {
      if (error.status) {
        setNotice(error.message);
      } else {
        const name = form.name.trim();
        const localRider = {
          ...form,
          name,
          code: `DEMO-${Date.now().toString().slice(-5)}`,
          initials: name.split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase(),
          status: "Offline",
          rating: 0,
          deliveries: 0,
        };
        setRecords(current => [localRider, ...current]);
        setForm({ name: "", phone: "", area: "", vehicle: "Two-wheeler" });
        setModalOpen(false);
        setNotice("API unavailable. Rider was added to this page's demo data only.");
      }
    } finally {
      setSaving(false);
    }
  };

  return <>
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" />PEOPLE & FLEET</div><h1>Rider management</h1><p>Manage rider profiles and availability from the connected roster.</p></div><button className="btn-primary" onClick={() => { setNotice(""); setModalOpen(true); }}>Invite rider</button></div>
    <div className="metrics-grid rider-metrics"><MetricCard title="Total riders" value={records.length} icon={Bike} tone="tone-blue" note="Records in the rider directory" /><MetricCard title="Available now" value={available} icon={Radio} tone="tone-green" note="Ready for assignments" /><MetricCard title="On delivery" value={onDelivery} icon={Truck} tone="tone-orange" note="Currently assigned" /><MetricCard title="Avg. rating" value={averageRating} icon={Sparkles} tone="tone-purple" note="Average of recorded ratings" /></div>
    <div className="panel standalone-table">
      <div className="panel-head"><div><h2>Rider directory</h2><p>{visibleRiders.length} of {records.length} rider records</p></div></div>
      <div className="list-toolbar"><div className="filter-tabs">{["All riders", "Available", "On delivery", "Offline"].map(status => <button key={status} className={filter === status ? "active" : ""} onClick={() => setFilter(status)}>{status}<span>{status === "All riders" ? records.length : records.filter(rider => rider.status === status).length}</span></button>)}</div><label className="search-field"><Search size={15} /><input placeholder="Search riders" value={query} onChange={event => setQuery(event.target.value)} /></label></div>
      {notice && <p className="form-notice" role="status">{notice}</p>}
      <div className="rider-directory">{visibleRiders.map(rider => <div className="directory-row" key={rider.code}><div className="rider-avatar directory-avatar">{rider.initials || rider.name?.slice(0, 2).toUpperCase()}</div><div className="rider-detail"><b>{rider.name}</b><span>{rider.code} · {rider.area || "Area not set"}</span></div><select aria-label={`${rider.name} availability`} value={rider.status} onChange={event => updateStatus(rider, event.target.value)}><option>Available</option><option>On delivery</option><option>Offline</option></select><span className="directory-rating">★ {Number(rider.rating || 0).toFixed(1)}</span><span className="directory-deliveries">{rider.deliveries || 0} completed deliveries</span></div>)}{visibleRiders.length === 0 && <div className="empty-state"><Bike size={24} /><b>No matching riders</b><span>Change the search or status filter.</span></div>}</div>
    </div>
    {modalOpen && <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && setModalOpen(false)}><form className="modal-card" onSubmit={createRider}>
      <div className="modal-head"><div><span className="eyebrow"><span className="eyebrow-line" />RIDER DIRECTORY</span><h2>Add rider</h2><p>Required details are saved to the rider API.</p></div><button type="button" className="icon-btn" onClick={() => setModalOpen(false)} aria-label="Close"><X size={18} /></button></div>
      <label className="form-label">Rider name<input required value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} /></label>
      <label className="form-label">Phone number<input required type="tel" value={form.phone} onChange={event => setForm(current => ({ ...current, phone: event.target.value }))} /></label>
      <label className="form-label">Service area<input required value={form.area} onChange={event => setForm(current => ({ ...current, area: event.target.value }))} /></label>
      <label className="form-label">Vehicle<input value={form.vehicle} onChange={event => setForm(current => ({ ...current, vehicle: event.target.value }))} /></label>
      <div className="modal-actions"><button type="button" className="btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button className="btn-primary" disabled={saving}>{saving ? "Saving…" : "Add rider"}</button></div>
    </form></div>}
  </>;
}

function TrackingPage({ riders }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All riders");
  const matchingRiders = riders.filter(rider =>
    `${rider.name} ${rider.code} ${rider.area}`.toLowerCase().includes(query.toLowerCase())
    && (filter === "All riders" || rider.status === filter)
  );
  return <>
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" />FLEET STATUS</div><h1>Live tracking</h1><p>Current rider availability; GPS coordinates are not collected by this API.</p></div></div>
    <div className="tracking-layout"><section className="panel tracking-map"><div className="tracking-map-head"><label className="search-field"><Search size={15} /><input placeholder="Search rider or service area" value={query} onChange={event => setQuery(event.target.value)} /></label><label className="tracking-filter"><Filter size={14} /><select aria-label="Filter riders by availability" value={filter} onChange={event => setFilter(event.target.value)}><option>All riders</option><option>Available</option><option>On delivery</option><option>Offline</option></select></label></div><div className="empty-state"><MapPin size={24} /><b>Location data unavailable</b><span>Connect a GPS/location provider to show riders on a live map.</span></div></section>
      <section className="panel tracking-sidebar"><div className="panel-head"><div><h2>Rider roster <span className="count-badge">{matchingRiders.length}</span></h2><p>Filtered from current rider records</p></div></div>{matchingRiders.map(rider => <div className="tracking-rider" key={rider.code}><div className="rider-avatar">{rider.initials || rider.name?.slice(0, 2).toUpperCase()}</div><div className="rider-detail"><b>{rider.name}</b><span>{rider.area || "Area not set"}</span></div><StatusPill status={rider.status} /></div>)}{matchingRiders.length === 0 && <div className="empty-state">No matching riders.</div>}</section>
    </div>
  </>;
}

function OnDCPage({ apiOnline, onRefresh, orders }) {
  const [filter, setFilter] = useState("All ONDC orders");
  const { records, changeStatus, notice } = useOrderStatuses(orders);
  const [configuration, setConfiguration] = useState(null);
  const [configForm, setConfigForm] = useState({
    environment: "preprod",
    subscriberId: "",
    uniqueKeyId: "",
    gatewayUrl: "",
    callbackUrl: `${window.location.origin}/ondc`,
    signingPrivateKey: "",
    encryptionPrivateKey: ""
  });
  const [configOpen, setConfigOpen] = useState(false);
  const [configLoading, setConfigLoading] = useState(true);
  const [configSaving, setConfigSaving] = useState(false);
  const [configError, setConfigError] = useState("");
  const [configNotice, setConfigNotice] = useState("");
  const [visibleSigningKey, setVisibleSigningKey] = useState(false);
  const [visibleEncryptionKey, setVisibleEncryptionKey] = useState(false);
  const [onboardingForm, setOnboardingForm] = useState({
    legalEntityName: "",
    businessAddress: "",
    gstNo: "",
    panName: "",
    panNo: "",
    incorporationDate: "",
    authorizedSignatoryName: "",
    authorizedSignatoryAddress: "",
    email: "",
    mobileNo: "",
    domains: "ONDC:LOG10, ONDC:LOG11",
    cityCodes: "*",
    msn: "",
    confirmWhitelisted: false
  });
  const [keyGenerating, setKeyGenerating] = useState(false);
  const [subscriptionStarting, setSubscriptionStarting] = useState(false);
  const [onboardingError, setOnboardingError] = useState("");
  const [onboardingNotice, setOnboardingNotice] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest("/ondc/config")
      .then(saved => {
        if (!active) return;
        setConfiguration(saved);
        setConfigForm(current => ({
          ...current,
          environment: saved.environment || "preprod",
          subscriberId: saved.subscriberId || "",
          uniqueKeyId: saved.uniqueKeyId || "",
          gatewayUrl: saved.gatewayUrl || "",
          callbackUrl: !saved.callbackUrl || /\/admin\.html\/?$/.test(saved.callbackUrl)
            ? `${window.location.origin}/ondc`
            : saved.callbackUrl
        }));
      })
      .catch(requestError => {
        if (active) setConfigError(requestError.message || "Could not load ONDC configuration.");
      })
      .finally(() => {
        if (active) setConfigLoading(false);
      });
    return () => { active = false; };
  }, []);

  const updateConfigForm = event => {
    setConfigForm(current => ({ ...current, [event.target.name]: event.target.value }));
  };

  const updateOnboardingForm = event => {
    const { name, value, type, checked } = event.target;
    setOnboardingForm(current => ({ ...current, [name]: type === "checkbox" ? checked : value }));
  };

  const closeConfigForm = () => {
    setConfigOpen(false);
    setConfigForm(current => ({ ...current, signingPrivateKey: "", encryptionPrivateKey: "" }));
    setVisibleSigningKey(false);
    setVisibleEncryptionKey(false);
  };

  const saveConfiguration = async event => {
    event.preventDefault();
    setConfigSaving(true);
    setConfigError("");
    setConfigNotice("");
    const payload = {
      environment: configForm.environment,
      subscriberId: configForm.subscriberId,
      uniqueKeyId: configForm.uniqueKeyId,
      gatewayUrl: configForm.gatewayUrl,
      callbackUrl: configForm.callbackUrl
    };
    if (configForm.signingPrivateKey.trim()) payload.signingPrivateKey = configForm.signingPrivateKey;
    if (configForm.encryptionPrivateKey.trim()) payload.encryptionPrivateKey = configForm.encryptionPrivateKey;
    try {
      const saved = await apiRequest("/ondc/config", {
        method: "PUT",
        body: JSON.stringify(payload)
      });
      setConfiguration(saved);
      closeConfigForm();
      setConfigNotice(saved.signingPrivateKeyConfigured && saved.encryptionPrivateKeyConfigured
        ? "Configuration saved securely. This does not yet establish a live ONDC connection."
        : "Endpoint details saved. Add both private keys to complete the setup.");
    } catch (requestError) {
      setConfigError(requestError.message || "Could not save ONDC configuration.");
    } finally {
      setConfigSaving(false);
    }
  };

  const generateFreshKeys = async () => {
    setKeyGenerating(true);
    setOnboardingError("");
    setOnboardingNotice("");
    try {
      const saved = await apiRequest("/ondc/keys/generate", { method: "POST" });
      setConfiguration(saved);
      setConfigForm(current => ({ ...current, uniqueKeyId: saved.uniqueKeyId || current.uniqueKeyId }));
      setOnboardingNotice("Fresh signing and encryption keys generated and stored securely. Use the public keys below for pre-production whitelisting.");
    } catch (requestError) {
      setOnboardingError(requestError.message || "Could not generate fresh ONDC keys.");
    } finally {
      setKeyGenerating(false);
    }
  };

  const startSubscription = async event => {
    event.preventDefault();
    setSubscriptionStarting(true);
    setOnboardingError("");
    setOnboardingNotice("");
    const payload = {
      ...onboardingForm,
      panNo: onboardingForm.panNo.trim().toUpperCase(),
      gstNo: onboardingForm.gstNo.trim().toUpperCase(),
      domains: onboardingForm.domains.split(",").map(value => value.trim()).filter(Boolean),
      cityCodes: onboardingForm.cityCodes.split(",").map(value => value.trim()).filter(Boolean),
      msn: onboardingForm.msn === "true"
    };
    try {
      const saved = await apiRequest("/ondc/subscribe", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      setConfiguration(saved);
      setOnboardingNotice(saved.registryResult?.message || "Registry response received.");
    } catch (requestError) {
      setOnboardingError(requestError.message || "Could not confirm the ONDC registry response.");
      try {
        setConfiguration(await apiRequest("/ondc/config"));
      } catch (refreshError) {
        setOnboardingError(`${requestError.message || "Could not confirm the ONDC registry response."} Configuration status could not be refreshed: ${refreshError.message}`);
      }
    } finally {
      setSubscriptionStarting(false);
    }
  };

  const allRows = records.filter(order => order.channel === "ONDC");
  const rows = allRows.filter(order => filter === "All ONDC orders"
    || (filter === "Active" && activeStatuses.includes(order.status))
    || order.status === filter);
  const revenue = rows.reduce((sum, order) => sum + Number(order.amount || 0), 0);
  const keysSaved = configuration?.signingPrivateKeyConfigured && configuration?.encryptionPrivateKeyConfigured;
  const configStatus = configLoading ? "Loading" : !configuration?.configured ? "Not configured" : keysSaved ? "Saved · not connected" : "Setup incomplete";
  return <>
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" />NETWORK INTEGRATION</div><h1>ONDC network</h1><p>ONDC transaction records and backend availability.</p></div><button className="btn-secondary" onClick={onRefresh}>Refresh data <ArrowRight size={14} /></button></div>
    <div className="ondc-status-banner"><div className="ondc-orb"><Layers3 size={22} /></div><div className="ondc-banner-copy"><span>BACKEND STATUS</span><h2>{apiOnline ? "API and database connected" : "Backend unavailable"}</h2><p>{apiOnline ? "This confirms database connectivity only; live ONDC gateway integration is not configured." : "Showing the available demo order records."}</p></div><div className="connected-indicator"><i />{apiOnline ? "API ONLINE" : "DEMO MODE"}</div></div>
    <div className="metrics-grid ondc-metrics"><MetricCard title="ONDC orders" value={rows.length} icon={PackageCheck} note="Records marked ONDC" /><MetricCard title="Active ONDC orders" value={rows.filter(order => activeStatuses.includes(order.status)).length} icon={Activity} tone="tone-blue" note="Not delivered or cancelled" /><MetricCard title="Delivered ONDC orders" value={rows.filter(order => order.status === "Delivered").length} icon={CheckCircle2} tone="tone-green" note="Completed records" /><MetricCard title="ONDC order value" value={currency(revenue)} icon={IndianRupee} tone="tone-purple" note="Total recorded order fees" /></div>
    <section className="panel orders-panel"><div className="panel-head"><div><h2>ONDC orders <span className="count-badge">{rows.length}</span></h2><p>Orders whose channel is marked ONDC.</p></div></div><div className="list-toolbar"><div className="filter-tabs">{["All ONDC orders", "Active", "Delivered", "Cancelled"].map(status => <button key={status} className={filter === status ? "active" : ""} onClick={() => setFilter(status)}>{status}<span>{status === "All ONDC orders" ? allRows.length : status === "Active" ? allRows.filter(order => activeStatuses.includes(order.status)).length : allRows.filter(order => order.status === status).length}</span></button>)}</div></div>{notice && <p className="form-notice" role="status">{notice}</p>}<OrdersTable orders={rows} onStatusChange={changeStatus} /></section>
    <section className="panel ondc-config-panel">
      <div className="panel-head">
        <div><h2>ONDC gateway configuration</h2><p>Save your authorised endpoint and key details securely.</p></div>
        <span className={`ondc-config-status ${keysSaved ? "is-saved" : ""}`}><i />{configStatus}</span>
      </div>
      {configError && <p className="api-error" role="alert">{configError}</p>}
      {configNotice && <p className="api-notice" role="status">{configNotice}</p>}
      {configuration?.configured && <div className="ondc-config-summary">
        <div><span>Environment</span><b>{configuration.environment === "production" ? "Production" : "Pre-production"}</b></div>
        <div><span>Subscriber ID</span><b>{configuration.subscriberId}</b></div>
        <div><span>Signing / encryption keys</span><b>{configuration.signingPrivateKeyConfigured ? "Signing saved" : "Signing missing"} · {configuration.encryptionPrivateKeyConfigured ? "Encryption saved" : "Encryption missing"}</b></div>
        <div><span>Gateway endpoint</span><b>{configuration.gatewayUrl}</b></div>
      </div>}
      <div className="ondc-config-actions">
        <span>Credentials are encrypted at rest. A saved configuration does not mean the network is connected.</span>
        <button type="button" className="btn-primary" onClick={() => { if (configOpen) closeConfigForm(); else setConfigOpen(true); setConfigError(""); setConfigNotice(""); }}>
          <Settings size={15} />{configOpen ? "Close configuration" : configuration?.configured ? "Edit configuration" : "Configure gateway"}
        </button>
      </div>
      {configOpen && <form className="ondc-config-form" onSubmit={saveConfiguration}>
        <div className="ondc-config-fields">
          <label className="form-label">Environment<select name="environment" value={configForm.environment} onChange={updateConfigForm}><option value="preprod">Pre-production</option><option value="production">Production</option></select></label>
          <label className="form-label">ONDC subscriber ID<input name="subscriberId" required maxLength={255} value={configForm.subscriberId} onChange={updateConfigForm} placeholder="logistics.example.com" /></label>
          <label className="form-label">Unique key ID<input name="uniqueKeyId" required maxLength={128} value={configForm.uniqueKeyId} onChange={updateConfigForm} placeholder="Your registered ONDC key ID" /></label>
          <label className="form-label">Gateway URL (HTTPS)<input name="gatewayUrl" type="url" required pattern="https://.*" value={configForm.gatewayUrl} onChange={updateConfigForm} placeholder="https://authorised-gateway.example" /></label>
          <label className="form-label">Callback base URL (HTTPS)<input name="callbackUrl" type="url" required pattern="https://.*" value={configForm.callbackUrl} onChange={updateConfigForm} placeholder="https://your-domain.example/ondc" /></label>
          <div className="ondc-secret-field"><label className="form-label" htmlFor="ondc-signing-key">Signing private key (PEM or ONDC base64)<textarea id="ondc-signing-key" className={visibleSigningKey ? "is-visible" : ""} name="signingPrivateKey" rows="4" maxLength={16384} value={configForm.signingPrivateKey} onChange={updateConfigForm} placeholder={configuration?.signingPrivateKeyConfigured ? "Key saved securely. Leave blank to keep it unchanged." : "Optional: generate a fresh pair after saving settings"} autoComplete="off" spellCheck="false" /></label><button type="button" className="ondc-secret-toggle" aria-label={visibleSigningKey ? "Hide signing key" : "Show signing key"} onClick={() => setVisibleSigningKey(value => !value)}>{visibleSigningKey ? <EyeOff size={14} /> : <Eye size={14} />}</button></div>
          <div className="ondc-secret-field"><label className="form-label" htmlFor="ondc-encryption-key">Encryption private key (PEM or ONDC base64)<textarea id="ondc-encryption-key" className={visibleEncryptionKey ? "is-visible" : ""} name="encryptionPrivateKey" rows="4" maxLength={16384} value={configForm.encryptionPrivateKey} onChange={updateConfigForm} placeholder={configuration?.encryptionPrivateKeyConfigured ? "Key saved securely. Leave blank to keep it unchanged." : "Optional: generate a fresh pair after saving settings"} autoComplete="off" spellCheck="false" /></label><button type="button" className="ondc-secret-toggle" aria-label={visibleEncryptionKey ? "Hide encryption key" : "Show encryption key"} onClick={() => setVisibleEncryptionKey(value => !value)}>{visibleEncryptionKey ? <EyeOff size={14} /> : <Eye size={14} />}</button></div>
        </div>
        <p className="ondc-config-warning"><ShieldCheck size={15} />No .env entry is needed. The backend creates its local encryption key in <code>backend/.private</code>; keep that file backed up and private. You can save endpoint details first, then generate a fresh key pair below. Do not reuse private keys shared in chat.</p>
        <div className="modal-actions"><button type="button" className="btn-secondary" onClick={closeConfigForm}>Cancel</button><button type="submit" className="btn-primary" disabled={configSaving || configLoading}>{configSaving ? "Saving securely..." : "Save configuration"} <ArrowRight size={14} /></button></div>
      </form>}
      <div className="ondc-config-form">
        <div className="panel-head"><div><h3>Pre-production registry onboarding</h3><p>Generate fresh keys, complete your company details, then explicitly submit the signed seller-app request.</p></div></div>
        {onboardingError && <p className="api-error" role="alert">{onboardingError}</p>}
        {onboardingNotice && <p className="api-notice" role="status">{onboardingNotice}</p>}
        {configuration?.subscriptionStatus && configuration.subscriptionStatus !== "not_started" && <div className="ondc-config-summary">
          <div><span>Registry request</span><b>{configuration.subscriptionStatus.replaceAll("_", " ")}</b></div>
          {configuration.subscriptionRequestId && <div><span>Request ID</span><b>{configuration.subscriptionRequestId}</b></div>}
          {configuration.subscriptionSubmittedAt && <div><span>Submitted</span><b>{new Date(configuration.subscriptionSubmittedAt).toLocaleString()}</b></div>}
          {configuration.subscriptionResponseMessage && <div><span>Registry response</span><b>{configuration.subscriptionResponseMessage}</b></div>}
        </div>}
        <div className="ondc-config-actions">
          <span>{configuration?.keyGeneratedAt ? `Fresh keys generated ${new Date(configuration.keyGeneratedAt).toLocaleString()}.` : "Generate a new key pair before starting registration; previously exposed keys are not reused."}</span>
          <button type="button" className="btn-primary" onClick={generateFreshKeys} disabled={!configuration?.configured || configLoading || keyGenerating || subscriptionStarting}>
            <ShieldCheck size={15} />{keyGenerating ? "Generating securely..." : configuration?.keyGeneratedAt ? "Rotate keys again" : "Generate fresh key pair"}
          </button>
        </div>
        {configuration?.keyGeneratedAt && <div className="ondc-config-summary">
          <div><span>Unique key ID</span><b>{configuration.uniqueKeyId}</b></div>
          <div><span>Signing public key (share only with ONDC)</span><b>{configuration.signingPublicKey}</b></div>
          <div><span>Encryption public key (share only with ONDC)</span><b>{configuration.encryptionPublicKey}</b></div>
        </div>}
        {configuration?.keyGeneratedAt && <form className="ondc-config-form" onSubmit={startSubscription}>
          <div className="ondc-config-fields">
            <label className="form-label">Legal entity name<input name="legalEntityName" required maxLength={200} value={onboardingForm.legalEntityName} onChange={updateOnboardingForm} autoComplete="organization" /></label>
            <label className="form-label">Business address<textarea name="businessAddress" required maxLength={500} rows="2" value={onboardingForm.businessAddress} onChange={updateOnboardingForm} autoComplete="street-address" /></label>
            <label className="form-label">GSTIN<input name="gstNo" required maxLength={15} value={onboardingForm.gstNo} onChange={updateOnboardingForm} autoCapitalize="characters" /></label>
            <label className="form-label">PAN name as registered<input name="panName" required maxLength={200} value={onboardingForm.panName} onChange={updateOnboardingForm} /></label>
            <label className="form-label">Company PAN<input name="panNo" required maxLength={10} value={onboardingForm.panNo} onChange={updateOnboardingForm} autoCapitalize="characters" /></label>
            <label className="form-label">Date of incorporation<input name="incorporationDate" type="date" required value={onboardingForm.incorporationDate} onChange={updateOnboardingForm} /></label>
            <label className="form-label">Authorised signatory name<input name="authorizedSignatoryName" required maxLength={200} value={onboardingForm.authorizedSignatoryName} onChange={updateOnboardingForm} /></label>
            <label className="form-label">Authorised signatory address<textarea name="authorizedSignatoryAddress" required maxLength={500} rows="2" value={onboardingForm.authorizedSignatoryAddress} onChange={updateOnboardingForm} /></label>
            <label className="form-label">Contact email<input name="email" type="email" required maxLength={254} value={onboardingForm.email} onChange={updateOnboardingForm} autoComplete="email" /></label>
            <label className="form-label">Contact mobile (10 digits)<input name="mobileNo" type="tel" inputMode="numeric" pattern="[0-9]{10}" required maxLength={10} value={onboardingForm.mobileNo} onChange={updateOnboardingForm} autoComplete="tel-national" /></label>
            <label className="form-label">Logistics domains<input name="domains" required value={onboardingForm.domains} onChange={updateOnboardingForm} placeholder="ONDC:LOG10, ONDC:LOG11" /></label>
            <label className="form-label">ONDC city codes<input name="cityCodes" required value={onboardingForm.cityCodes} onChange={updateOnboardingForm} placeholder="std:080 or * if approved" /></label>
            <label className="form-label">Multi-seller network<select name="msn" required value={onboardingForm.msn} onChange={updateOnboardingForm}><option value="">Choose</option><option value="false">No</option><option value="true">Yes</option></select></label>
          </div>
          <p className="ondc-config-warning"><ShieldCheck size={15} />Company details are sent to ONDC for registration and are not saved in this app. The subscriber ID must already be whitelisted for pre-production; the fresh public keys above are included in this request. City-code registration does not mean you can serve every city.</p>
          <label className="form-label"><input type="checkbox" name="confirmWhitelisted" required checked={onboardingForm.confirmWhitelisted} onChange={updateOnboardingForm} /> I confirm this subscriber ID is whitelisted for pre-production, these are the intended fresh keys, and authorize sending these details to the ONDC registry.</label>
          <div className="modal-actions"><button type="submit" className="btn-primary" disabled={subscriptionStarting || keyGenerating || !configuration?.keyGeneratedAt}>{subscriptionStarting ? "Submitting to ONDC..." : "Start pre-production subscription"} <ArrowRight size={14} /></button></div>
        </form>}
      </div>
    </section>
  </>;
}

function OpsPageHeading({ eyebrow, title, description, actions }) {
  return <div className="page-heading ops-page-heading">
    <div><div className="eyebrow"><span className="eyebrow-line" />{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>
    {actions && <div className="heading-actions">{actions}</div>}
  </div>;
}

function OpsMetric({ title, value, note, icon: Icon, tone = "tone-orange" }) {
  return <div className="metric-card ops-metric-card">
    <div className={`metric-icon ${tone}`}><Icon size={17} /></div>
    <div className="metric-value">{value}</div>
    <div className="metric-label">{title}</div>
    <div className="metric-note">{note}</div>
  </div>;
}

function toOrderDate(order) {
  if (!order.createdAt) return null;
  const date = new Date(order.createdAt);
  return Number.isNaN(date.getTime()) ? null : date;
}

function ordersWithinDays(orders, days) {
  if (days === "all") return orders;
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - Number(days) + 1);
  return orders.filter(order => {
    const date = toOrderDate(order);
    return date && date >= start && date <= now;
  });
}

function formatOrderDate(order) {
  const date = toOrderDate(order);
  return date ? date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Date unavailable";
}

function PricingPage({ orders, onNavigate }) {
  const grouped = new Map();
  orders.forEach(order => {
    const type = String(order.type || "Unspecified");
    const amount = Number(order.amount) || 0;
    const group = grouped.get(type) || { type, count: 0, total: 0, minimum: amount, maximum: amount };
    group.count += 1;
    group.total += amount;
    group.minimum = Math.min(group.minimum, amount);
    group.maximum = Math.max(group.maximum, amount);
    grouped.set(type, group);
  });
  const rows = [...grouped.values()].sort((left, right) => right.count - left.count);
  const recordedValue = orders.reduce((sum, order) => sum + (Number(order.amount) || 0), 0);
  const average = orders.length ? recordedValue / orders.length : 0;
  const highest = orders.reduce((max, order) => Math.max(max, Number(order.amount) || 0), 0);
  return <>
    <OpsPageHeading eyebrow="COMMERCIAL" title="Pricing" description="Review order amounts by service type. These are recorded order values, not configured pricing rules."
      actions={<button className="btn-secondary btn-small" onClick={() => onNavigate?.("Orders")}><PackageOpen size={14} />View orders</button>} />
    <div className="ops-info-banner"><IndianRupee size={18} /><span><b>Pricing rules are not configured</b><small>The current backend stores order amounts but has no pricing-policy model. This view summarizes recorded values without presenting them as active rates.</small></span></div>
    <div className="metrics-grid ops-metrics">
      <OpsMetric title="Order types" value={rows.length} note="Observed in current orders" icon={Layers3} tone="tone-blue" />
      <OpsMetric title="Average order amount" value={currency(average)} note="Across recorded orders" icon={IndianRupee} tone="tone-green" />
      <OpsMetric title="Highest recorded amount" value={currency(highest)} note="Not a configured price cap" icon={ArrowUpRight} tone="tone-purple" />
      <OpsMetric title="Orders reviewed" value={orders.length} note="Current order records" icon={PackageCheck} />
    </div>
    <section className="panel orders-panel ops-table-panel">
      <div className="panel-head"><div><h2>Recorded amounts by service type</h2><p>Actual amount field from order records · all statuses</p></div><span className="ops-source-badge">Order data</span></div>
      <div className="table-wrap ops-table-wrap"><table className="orders-table ops-table">
        <thead><tr><th>SERVICE TYPE</th><th>ORDERS</th><th>AVERAGE AMOUNT</th><th>OBSERVED RANGE</th><th>PRICING POLICY</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.type}><td><b>{row.type}</b></td><td>{row.count}</td><td className="amount-cell">{currency(row.total / row.count)}</td><td>{currency(row.minimum)} – {currency(row.maximum)}</td><td><span className="ops-status-neutral">Not configured</span></td></tr>)}
          {!rows.length && <tr><td colSpan="5"><div className="empty-state"><IndianRupee size={24} /><b>No order amounts yet</b><span>Pricing insights will appear when order records are available.</span></div></td></tr>}
        </tbody>
      </table></div>
    </section>
  </>;
}

function PaymentsPage({ orders }) {
  const [period, setPeriod] = useState("30");
  const [channel, setChannel] = useState("All");
  const [query, setQuery] = useState("");
  const periodOrders = ordersWithinDays(orders, period);
  const rows = periodOrders.filter(order =>
    (channel === "All" || order.channel === channel)
    && `${order.orderId} ${order.customer} ${order.route}`.toLowerCase().includes(query.toLowerCase())
  );
  const eligible = periodOrders.filter(order => order.status !== "Cancelled");
  const recordedValue = eligible.reduce((sum, order) => sum + (Number(order.amount) || 0), 0);
  const directValue = eligible.filter(order => order.channel !== "ONDC").reduce((sum, order) => sum + (Number(order.amount) || 0), 0);
  const ondcValue = eligible.filter(order => order.channel === "ONDC").reduce((sum, order) => sum + (Number(order.amount) || 0), 0);
  return <>
    <OpsPageHeading eyebrow="REVENUE OPERATIONS" title="Payments" description="Order-value ledger from delivery records; provider payment transactions and capture status are not connected." />
    <div className="ops-info-banner ops-info-blue"><CreditCard size={18} /><span><b>These are order amounts, not confirmed collections</b><small>No payment gateway status, transaction ID, refund, or captured-payment data is stored in this app yet.</small></span></div>
    <div className="metrics-grid ops-metrics">
      <OpsMetric title="Recorded order value" value={currency(recordedValue)} note="Excludes cancelled orders" icon={IndianRupee} />
      <OpsMetric title="Direct channel" value={currency(directValue)} note="Non-ONDC order value" icon={CreditCard} tone="tone-blue" />
      <OpsMetric title="ONDC channel" value={currency(ondcValue)} note="ONDC-marked order value" icon={Layers3} tone="tone-purple" />
      <OpsMetric title="Cancelled orders" value={periodOrders.filter(order => order.status === "Cancelled").length} note="Excluded from recorded value" icon={CircleHelp} tone="tone-orange" />
    </div>
    <section className="panel orders-panel ops-table-panel">
      <div className="panel-head"><div><h2>Order-value ledger <span className="count-badge">{rows.length}</span></h2><p>Filter order records by date range and channel</p></div>
        <label className="ops-select-label">Period<select className="ops-select" value={period} onChange={event => setPeriod(event.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All dates</option></select></label>
      </div>
      <div className="list-toolbar"><div className="filter-tabs">{["All", "Direct", "ONDC"].map(value => <button key={value} className={channel === value ? "active" : ""} onClick={() => setChannel(value)}>{value}<span>{value === "All" ? periodOrders.length : periodOrders.filter(order => order.channel === value).length}</span></button>)}</div><label className="search-field"><Search size={15} /><input placeholder="Search order, customer or route" value={query} onChange={event => setQuery(event.target.value)} /></label></div>
      <div className="table-wrap ops-table-wrap"><table className="orders-table ops-table">
        <thead><tr><th>ORDER</th><th>CUSTOMER</th><th>CHANNEL</th><th>ORDER STATUS</th><th>RECORDED AMOUNT</th><th>DATE</th></tr></thead>
        <tbody>{rows.map(order => <tr key={order.orderId}><td><b>{order.orderId}</b></td><td>{order.customer}</td><td><span className={`channel-tag ${order.channel === "ONDC" ? "channel-ondc" : ""}`}>{order.channel || "Direct"}</span></td><td><StatusPill status={order.status} /></td><td className="amount-cell">{currency(order.amount)}</td><td>{formatOrderDate(order)}</td></tr>)}
          {!rows.length && <tr><td colSpan="6"><div className="empty-state"><CreditCard size={24} /><b>No matching order records</b><span>Try a wider date range or another channel.</span></div></td></tr>}
        </tbody>
      </table></div>
      <div className="ops-table-footer"><span>Showing order values only. Payment settlement status is unavailable.</span><button className="btn-secondary btn-small" onClick={() => downloadOrders(rows, "payments")}><FileText size={14} />Export CSV</button></div>
    </section>
  </>;
}

function SettlementsPage({ orders, onNavigate }) {
  const delivered = orders.filter(order => order.status === "Delivered");
  const grouped = new Map();
  delivered.forEach(order => {
    const rider = order.rider && order.rider !== "Assigning rider" ? order.rider : "Unassigned";
    const group = grouped.get(rider) || { rider, count: 0, orderValue: 0, latest: null };
    group.count += 1;
    group.orderValue += Number(order.amount) || 0;
    const date = toOrderDate(order);
    if (date && (!group.latest || date > group.latest)) group.latest = date;
    grouped.set(rider, group);
  });
  const rows = [...grouped.values()].sort((left, right) => right.orderValue - left.orderValue);
  const total = delivered.reduce((sum, order) => sum + (Number(order.amount) || 0), 0);
  return <>
    <OpsPageHeading eyebrow="PAYOUT OPERATIONS" title="Settlements" description="Completed-order summary by rider. Actual payout instructions and settlement states are not connected."
      actions={<button className="btn-secondary btn-small" onClick={() => onNavigate?.("Riders")}><Bike size={14} />Rider directory</button>} />
    <div className="ops-info-banner ops-info-blue"><Wallet size={18} /><span><b>Delivered order value is not a payout balance</b><small>Rider commission, adjustments, bank payout state, and settlement references are not stored. Do not treat these totals as payable amounts.</small></span></div>
    <div className="metrics-grid ops-metrics">
      <OpsMetric title="Delivered orders" value={delivered.length} note="Completed order records" icon={CheckCircle2} tone="tone-green" />
      <OpsMetric title="Delivered order value" value={currency(total)} note="Gross order amount only" icon={IndianRupee} tone="tone-purple" />
      <OpsMetric title="Riders with deliveries" value={rows.filter(row => row.rider !== "Unassigned").length} note="Rider names from order records" icon={Bike} tone="tone-blue" />
      <OpsMetric title="Settlement state" value="Unavailable" note="No settlement data source" icon={Clock3} tone="tone-orange" />
    </div>
    <section className="panel orders-panel ops-table-panel">
      <div className="panel-head"><div><h2>Delivered orders by rider</h2><p>Summed from completed order records</p></div><span className="ops-source-badge">Payouts not tracked</span></div>
      <div className="table-wrap ops-table-wrap"><table className="orders-table ops-table">
        <thead><tr><th>RIDER</th><th>DELIVERIES</th><th>GROSS ORDER VALUE</th><th>LAST DELIVERY</th><th>PAYOUT STATUS</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.rider}><td><b>{row.rider}</b></td><td>{row.count}</td><td className="amount-cell">{currency(row.orderValue)}</td><td>{row.latest ? row.latest.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Date unavailable"}</td><td><span className="ops-status-neutral">Not tracked</span></td></tr>)}
          {!rows.length && <tr><td colSpan="5"><div className="empty-state"><Wallet size={24} /><b>No delivered orders yet</b><span>Completed deliveries will be summarized here; payouts still need a connected settlement service.</span></div></td></tr>}
        </tbody>
      </table></div>
    </section>
  </>;
}

function ServiceAreasPage({ orders }) {
  const areas = new Map();
  const routes = new Map();
  orders.forEach(order => {
    const [pickup = "", destination = ""] = String(order.route || "").split("→").map(value => value.trim());
    if (!pickup || !destination) return;
    const route = `${pickup} → ${destination}`;
    const routeData = routes.get(route) || { route, count: 0, active: 0 };
    routeData.count += 1;
    if (activeStatuses.includes(order.status)) routeData.active += 1;
    routes.set(route, routeData);
    for (const [name, kind] of [[pickup, "pickup"], [destination, "delivery"]]) {
      const area = areas.get(name) || { name, pickups: 0, deliveries: 0, active: 0 };
      area[kind === "pickup" ? "pickups" : "deliveries"] += 1;
      if (activeStatuses.includes(order.status)) area.active += 1;
      areas.set(name, area);
    }
  });
  const areaRows = [...areas.values()].sort((left, right) => (right.pickups + right.deliveries) - (left.pickups + left.deliveries));
  const routeRows = [...routes.values()].sort((left, right) => right.count - left.count);
  const exportAreas = () => downloadCsv("service-areas.csv", ["area", "pickups", "deliveries", "active_orders"], areaRows.map(row => [row.name, row.pickups, row.deliveries, row.active]));
  return <>
    <OpsPageHeading eyebrow="NETWORK COVERAGE" title="Service areas" description="Observed pickup and delivery locations parsed from order route text—not configured service boundaries." actions={<button className="btn-secondary btn-small" onClick={exportAreas}><FileText size={14} />Export areas</button>} />
    <div className="ops-info-banner ops-info-blue"><MapPin size={18} /><span><b>Coverage zones are not configured</b><small>These locations come from existing order routes. No geographic boundary, radius, or location coordinates are stored.</small></span></div>
    <div className="metrics-grid ops-metrics">
      <OpsMetric title="Observed locations" value={areaRows.length} note="Distinct route endpoints" icon={MapPin} tone="tone-blue" />
      <OpsMetric title="Pickup records" value={areaRows.reduce((sum, row) => sum + row.pickups, 0)} note="From order origins" icon={PackageOpen} tone="tone-orange" />
      <OpsMetric title="Delivery records" value={areaRows.reduce((sum, row) => sum + row.deliveries, 0)} note="From order destinations" icon={Truck} tone="tone-green" />
      <OpsMetric title="Active routes" value={routeRows.reduce((sum, row) => sum + row.active, 0)} note="Orders not delivered or cancelled" icon={Activity} tone="tone-purple" />
    </div>
    <div className="dashboard-grid ops-area-grid">
      <section className="panel"><div className="panel-head"><div><h2>Location activity</h2><p>Counts from route endpoints</p></div></div>
        <div className="ops-area-list">{areaRows.slice(0, 8).map((area, index) => <div className="ops-area-row" key={area.name}><span className="ops-area-rank">{String(index + 1).padStart(2, "0")}</span><span className="ops-area-name"><b>{area.name}</b><small>{area.active} active order{area.active === 1 ? "" : "s"}</small></span><span><b>{area.pickups}</b><small>Pickup</small></span><span><b>{area.deliveries}</b><small>Drop</small></span></div>)}
          {!areaRows.length && <div className="ops-inline-empty"><MapPin size={20} /><span>No route locations recorded yet.</span></div>}
        </div>
      </section>
      <section className="panel"><div className="panel-head"><div><h2>Most-used routes</h2><p>Route strings on order records</p></div></div>
        <div className="ops-route-list">{routeRows.slice(0, 6).map(row => <div className="ops-route-row" key={row.route}><span><MapPin size={14} /></span><div><b>{row.route}</b><small>{row.active} active · {row.count} total</small></div></div>)}
          {!routeRows.length && <div className="ops-inline-empty"><MapPin size={20} /><span>No route records available.</span></div>}
        </div>
      </section>
    </div>
  </>;
}

function ComplaintsPage({ onNavigate }) {
  return <>
    <OpsPageHeading eyebrow="CUSTOMER CARE" title="Complaints" description="A dedicated case queue is required to manage complaints, ownership, and resolution history." />
    <div className="metrics-grid ops-metrics">
      <OpsMetric title="Complaint records" value="Unavailable" note="No complaint endpoint connected" icon={CircleHelp} tone="tone-orange" />
      <OpsMetric title="Open cases" value="Unavailable" note="No case status is stored" icon={Clock3} tone="tone-blue" />
      <OpsMetric title="Resolution time" value="Unavailable" note="No SLA tracking configured" icon={CheckCircle2} tone="tone-green" />
      <OpsMetric title="Assigned agents" value="Unavailable" note="No case ownership model" icon={Users} tone="tone-purple" />
    </div>
    <section className="panel ops-complaints-empty">
      <div className="ops-empty-icon"><CircleHelp size={23} /></div>
      <span className="eyebrow"><span className="eyebrow-line" />CASE MANAGEMENT</span>
      <h2>Complaint intake is not connected</h2>
      <p>This workspace has no complaint records or intake API yet. Orders marked cancelled or delayed are not automatically treated as complaints.</p>
      <div className="ops-empty-actions"><button className="btn-secondary" onClick={() => onNavigate?.("Orders")}><PackageOpen size={15} />Review orders</button><button className="btn-primary" onClick={() => onNavigate?.("Settings")}><Settings size={15} />View workspace setup</button></div>
    </section>
  </>;
}

function buildReportSeries(orders, days) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const rangeStart = new Date(today);
  rangeStart.setDate(rangeStart.getDate() - days + 1);
  const interval = days === 7 ? 1 : days === 30 ? 3 : 7;
  const buckets = [];
  for (let offset = 0; offset < days; offset += interval) {
    const start = new Date(rangeStart);
    start.setDate(start.getDate() + offset);
    const end = new Date(start);
    end.setDate(end.getDate() + interval);
    const bucketOrders = orders.filter(order => {
      const date = toOrderDate(order);
      return date && date >= start && date < end;
    });
    buckets.push({
      day: start.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
      revenue: bucketOrders.filter(order => order.status !== "Cancelled").reduce((sum, order) => sum + (Number(order.amount) || 0), 0),
      orders: bucketOrders.length
    });
  }
  return buckets;
}

function ReportsPage({ orders }) {
  const [days, setDays] = useState(30);
  const datedOrders = ordersWithinDays(orders, String(days));
  const billableOrders = datedOrders.filter(order => order.status !== "Cancelled");
  const totalValue = billableOrders.reduce((sum, order) => sum + (Number(order.amount) || 0), 0);
  const completionRate = datedOrders.length ? Math.round((datedOrders.filter(order => order.status === "Delivered").length / datedOrders.length) * 100) : 0;
  const averageOrder = billableOrders.length ? totalValue / billableOrders.length : 0;
  const series = buildReportSeries(datedOrders, days);
  const statuses = ["Pickup pending", "Rider assigned", "In transit", "Delivered", "Cancelled"].map(status => ({
    status,
    count: datedOrders.filter(order => order.status === status).length
  }));
  const routes = new Map();
  datedOrders.forEach(order => {
    const route = String(order.route || "Route not recorded");
    routes.set(route, (routes.get(route) || 0) + 1);
  });
  const topRoutes = [...routes.entries()].sort((left, right) => right[1] - left[1]).slice(0, 5);
  return <>
    <OpsPageHeading eyebrow="BUSINESS INTELLIGENCE" title="Reports & analytics" description="Operational trends calculated from dated order records. Unavailable timestamps are excluded."
      actions={<><label className="ops-select-label">Date range<select className="ops-select" value={days} onChange={event => setDays(Number(event.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></label><button className="btn-secondary btn-small" onClick={() => downloadOrders(datedOrders, "reports")}><FileText size={14} />Export</button></>} />
    <div className="metrics-grid ops-metrics">
      <OpsMetric title="Dated orders" value={datedOrders.length} note={`Last ${days} days`} icon={PackageCheck} tone="tone-blue" />
      <OpsMetric title="Recorded order value" value={currency(totalValue)} note="Excludes cancelled orders" icon={IndianRupee} tone="tone-purple" />
      <OpsMetric title="Completion rate" value={`${completionRate}%`} note="Delivered / dated orders" icon={CheckCircle2} tone="tone-green" />
      <OpsMetric title="Average order amount" value={currency(averageOrder)} note="Non-cancelled order records" icon={Activity} />
    </div>
    <div className="dashboard-grid ops-report-grid">
      <section className="panel performance-panel"><div className="panel-head"><div><h2>Order value trend</h2><p>Recorded amounts over the selected period</p></div><span className="ops-source-badge">INR</span></div>
        {datedOrders.length
          ? <div className="ops-report-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={series} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><defs><linearGradient id="opsReportGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f47a35" stopOpacity={0.2} /><stop offset="100%" stopColor="#f47a35" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="#eef1f5" strokeDasharray="3 4" vertical={false} /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "#98a2b3", fontSize: 10 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#98a2b3", fontSize: 10 }} tickFormatter={value => `₹${value}`} /><Tooltip formatter={value => [currency(value), "Order value"]} /><Area type="monotone" dataKey="revenue" stroke="#f47a35" strokeWidth={2.5} fill="url(#opsReportGradient)" /></AreaChart></ResponsiveContainer></div>
          : <div className="ops-inline-empty"><Activity size={20} /><span>No dated orders in this period.</span></div>}
      </section>
      <section className="panel"><div className="panel-head"><div><h2>Order status mix</h2><p>All statuses in selected period</p></div></div>
        <div className="ops-status-breakdown">{statuses.map(item => <div className="ops-status-row" key={item.status}><span>{item.status}</span><div><i style={{ width: `${datedOrders.length ? item.count / datedOrders.length * 100 : 0}%` }} /></div><b>{item.count}</b></div>)}</div>
      </section>
    </div>
    <section className="panel ops-top-routes"><div className="panel-head"><div><h2>Top routes</h2><p>Most frequent route text in the selected period</p></div><span className="ops-source-badge">Order records</span></div>
      {topRoutes.length ? <div className="ops-route-list">{topRoutes.map(([route, count]) => <div className="ops-route-row" key={route}><span><MapPin size={14} /></span><div><b>{route}</b><small>{count} order{count === 1 ? "" : "s"}</small></div></div>)}</div> : <div className="ops-inline-empty"><MapPin size={20} /><span>No route data in this period.</span></div>}
    </section>
  </>;
}

function SettingsPage({ apiOnline, onRefresh, onNavigate }) {
  return <>
    <OpsPageHeading eyebrow="WORKSPACE CONTROL" title="Settings" description="Review workspace and service configuration. Secrets and server environment values are never displayed here."
      actions={<button className="btn-secondary btn-small" onClick={onRefresh}><RefreshCw size={14} />Refresh status</button>} />
    <div className="settings-grid ops-settings-grid">
      <section className="panel ops-settings-card"><div className="ops-settings-icon tone-blue"><BriefcaseBusiness size={18} /></div><div className="ops-settings-title"><h2>Workspace</h2><span>DEFAULT</span></div><p>Trimurya Logistics</p><small>Operations workspace · Currency INR (₹)</small></section>
      <section className="panel ops-settings-card"><div className={`ops-settings-icon ${apiOnline ? "tone-green" : "tone-orange"}`}><Radio size={18} /></div><div className="ops-settings-title"><h2>API & database</h2><span className={apiOnline ? "ops-connected" : "ops-disconnected"}>{apiOnline ? "CONNECTED" : "DEMO MODE"}</span></div><p>{apiOnline ? "Backend reachable" : "Backend not available"}</p><small>Order and rider records may be demo data while disconnected.</small></section>
      <section className="panel ops-settings-card"><div className="ops-settings-icon tone-green"><ShieldCheck size={18} /></div><div className="ops-settings-title"><h2>Admin access</h2><span>PROTECTED</span></div><p>Authenticated admin session</p><small>HttpOnly session cookie · 8-hour expiry</small></section>
      <section className="panel ops-settings-card"><div className="ops-settings-icon tone-purple"><CreditCard size={18} /></div><div className="ops-settings-title"><h2>External integrations</h2><span>MANAGED</span></div><p>Provider credentials stay encrypted</p><small>Configure API providers and keys in API management.</small><button className="link-button" onClick={() => onNavigate?.("API")}>Open API management <ArrowRight size={13} /></button></section>
    </div>
    <div className="ops-info-banner"><Settings size={18} /><span><b>Server-level settings are managed outside this page</b><small>Admin credentials, database connection, allowed frontend origins, and encryption keys are configured in the backend environment. Editing them in the browser is not supported.</small></span></div>
  </>;
}

function CustomersPage({ orders }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All names");
  const customers = new Map();
  orders.forEach(order => {
    const name = String(order.customer || "").trim();
    if (!name) return;
    const key = name.toLocaleLowerCase();
    const customer = customers.get(key) || { name, orderCount: 0, orderValue: 0, cancelled: 0, latest: null };
    customer.orderCount += 1;
    if (order.status === "Cancelled") customer.cancelled += 1;
    else customer.orderValue += Number(order.amount) || 0;
    const date = toOrderDate(order);
    if (date && (!customer.latest || date > customer.latest)) customer.latest = date;
    customers.set(key, customer);
  });
  const allCustomers = [...customers.values()].sort((left, right) => right.orderCount - left.orderCount || left.name.localeCompare(right.name));
  const visibleCustomers = allCustomers.filter(customer => {
    const matchesSearch = customer.name.toLocaleLowerCase().includes(query.toLocaleLowerCase());
    const matchesFilter = filter === "All names"
      || (filter === "Repeat" && customer.orderCount > 1)
      || (filter === "Single order" && customer.orderCount === 1);
    return matchesSearch && matchesFilter;
  });
  const repeatCustomers = allCustomers.filter(customer => customer.orderCount > 1).length;
  const orderValue = allCustomers.reduce((sum, customer) => sum + customer.orderValue, 0);
  const exportCustomers = () => downloadCsv(
    "customer-activity.csv",
    ["customer_name", "order_count", "recorded_order_value_excluding_cancelled", "cancelled_orders", "latest_order_date"],
    visibleCustomers.map(customer => [
      customer.name,
      customer.orderCount,
      customer.orderValue,
      customer.cancelled,
      customer.latest ? customer.latest.toISOString() : ""
    ])
  );
  return <>
    <OpsPageHeading eyebrow="CUSTOMER OPERATIONS" title="Customers" description="Customer activity grouped from order names. Dedicated customer profiles and contact records are not connected."
      actions={<button className="btn-secondary btn-small" onClick={exportCustomers}><FileText size={14} />Export directory</button>} />
    <div className="ops-info-banner ops-info-blue"><Users size={18} /><span><b>Directory is based on customer names in orders</b><small>There are no customer IDs or profile records, so matching names are grouped together and may not represent unique people.</small></span></div>
    <div className="metrics-grid ops-metrics">
      <OpsMetric title="Customer names" value={allCustomers.length} note="Distinct names in orders" icon={Users} tone="tone-blue" />
      <OpsMetric title="Repeat names" value={repeatCustomers} note="More than one order record" icon={Activity} tone="tone-green" />
      <OpsMetric title="Orders" value={orders.length} note="Across all customer names" icon={PackageCheck} tone="tone-purple" />
      <OpsMetric title="Recorded order value" value={currency(orderValue)} note="Excludes cancelled orders" icon={IndianRupee} />
    </div>
    <section className="panel orders-panel ops-table-panel">
      <div className="panel-head"><div><h2>Customer activity <span className="count-badge">{visibleCustomers.length}</span></h2><p>Order frequency and non-cancelled order amounts</p></div><span className="ops-source-badge">From orders</span></div>
      <div className="list-toolbar">
        <div className="filter-tabs">{["All names", "Repeat", "Single order"].map(value => <button key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{value}<span>{value === "All names" ? allCustomers.length : value === "Repeat" ? repeatCustomers : allCustomers.filter(customer => customer.orderCount === 1).length}</span></button>)}</div>
        <label className="search-field"><Search size={15} /><input placeholder="Search customer name" value={query} onChange={event => setQuery(event.target.value)} /></label>
      </div>
      <div className="table-wrap ops-table-wrap"><table className="orders-table ops-table">
        <thead><tr><th>CUSTOMER NAME</th><th>ORDERS</th><th>RECORDED ORDER VALUE</th><th>CANCELLED</th><th>LATEST ORDER</th></tr></thead>
        <tbody>{visibleCustomers.map(customer => <tr key={customer.name.toLocaleLowerCase()}><td><b>{customer.name}</b></td><td>{customer.orderCount}</td><td className="amount-cell">{currency(customer.orderValue)}</td><td>{customer.cancelled}</td><td>{customer.latest ? customer.latest.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Date unavailable"}</td></tr>)}
          {!visibleCustomers.length && <tr><td colSpan="5"><div className="empty-state"><Users size={24} /><b>No matching customers</b><span>Try another name or filter. Customer activity appears when orders include a customer name.</span></div></td></tr>}
        </tbody>
      </table></div>
    </section>
  </>;
}

function SellersPage({ orders, onNavigate }) {
  const ondcOrders = orders.filter(order => order.channel === "ONDC").length;
  const directOrders = orders.filter(order => order.channel !== "ONDC").length;
  return <>
    <OpsPageHeading eyebrow="PARTNER NETWORK" title="Sellers" description="Seller onboarding and profile management require a seller directory that is not connected to this workspace." />
    <div className="metrics-grid ops-metrics">
      <OpsMetric title="Seller profiles" value="Unavailable" note="No seller records endpoint" icon={ShoppingBag} tone="tone-orange" />
      <OpsMetric title="ONDC orders" value={ondcOrders} note="Orders marked with ONDC channel" icon={Layers3} tone="tone-purple" />
      <OpsMetric title="Direct orders" value={directOrders} note="Orders marked Direct or unspecified" icon={PackageOpen} tone="tone-blue" />
      <OpsMetric title="Seller status" value="Not tracked" note="No onboarding or approval state" icon={ShieldCheck} tone="tone-green" />
    </div>
    <div className="ops-info-banner ops-info-blue"><ShoppingBag size={18} /><span><b>Order channels do not identify sellers</b><small>The current order records contain customer, route, rider, amount, and channel fields—but no seller ID, shop profile, catalog, or onboarding status.</small></span></div>
    <section className="panel ops-sellers-empty">
      <div className="ops-empty-icon ops-seller-icon"><ShoppingBag size={23} /></div>
      <span className="eyebrow"><span className="eyebrow-line" />SELLER DIRECTORY</span>
      <h2>Seller management is not configured</h2>
      <p>No seller records are available to list or edit. ONDC and Direct order totals above are channel counts only; they are not seller counts.</p>
      <div className="ops-seller-requirements">
        <div><span>01</span><b>Seller profile records</b><small>Business name, contact, and service location</small></div>
        <div><span>02</span><b>Onboarding and approval</b><small>Verification status and account ownership</small></div>
        <div><span>03</span><b>Seller API connection</b><small>Persistent create, update, and directory endpoints</small></div>
      </div>
      <div className="ops-empty-actions"><button className="btn-secondary" onClick={() => onNavigate?.("Orders")}><PackageOpen size={15} />Review order channels</button><button className="btn-primary" onClick={() => onNavigate?.("Overview")}><ArrowRight size={15} />Back to overview</button></div>
    </section>
  </>;
}

function GenericPage({ page, orders, riders, apiOnline, onRefresh, onNavigate }) {
  if (page === "Customers") return <CustomersPage orders={orders} />;
  if (page === "Sellers") return <SellersPage orders={orders} onNavigate={onNavigate} />;
  if (page === "Pricing") return <PricingPage orders={orders} onNavigate={onNavigate} />;
  if (page === "Payments") return <PaymentsPage orders={orders} />;
  if (page === "Settlements") return <SettlementsPage orders={orders} onNavigate={onNavigate} />;
  if (page === "Service areas") return <ServiceAreasPage orders={orders} />;
  if (page === "Complaints") return <ComplaintsPage onNavigate={onNavigate} />;
  if (page === "Reports & analytics") return <ReportsPage orders={orders} />;
  if (page === "Settings") return <SettingsPage apiOnline={apiOnline} onRefresh={onRefresh} onNavigate={onNavigate} />;
  return <DirectoryPage page={page} orders={orders} riders={riders} />;
}

function DirectoryPage({ page, orders, riders }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All orders");
  const { records, changeStatus, notice } = useOrderStatuses(orders);
  const customers = new Set(records.map(order => order.customer).filter(Boolean)).size;
  const orderValue = records.filter(order => order.status !== "Cancelled").reduce((sum, order) => sum + Number(order.amount || 0), 0);
  const delivered = records.filter(order => order.status === "Delivered").length;
  const serviceAreas = new Set(records.map(order => order.route?.split("→")[1]?.trim()).filter(Boolean)).size;
  const visibleOrders = records.filter(order => {
    const matchesStatus = filter === "All orders"
      || (filter === "Active" && activeStatuses.includes(order.status))
      || order.status === filter;
    const matchesSearch = `${order.orderId} ${order.customer} ${order.route} ${order.rider}`.toLowerCase().includes(query.toLowerCase());
    return matchesStatus && matchesSearch;
  });
  const primary = page === "Customers" ? customers
    : page === "Service areas" ? serviceAreas
      : page === "Payments" ? currency(orderValue)
        : page === "Settlements" ? currency(orders.filter(order => order.status === "Delivered").reduce((sum, order) => sum + Number(order.amount || 0), 0))
          : page === "Reports & analytics" ? currency(orderValue) : "Not modelled";
  return <>
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" />NETWORK DATA</div><h1>{page}</h1><p>Summary derived from available order and rider API records.</p></div></div>
    <div className="metrics-grid"><MetricCard title={page === "Customers" ? "Distinct customers" : page === "Payments" ? "Recorded order value" : page === "Settlements" ? "Delivered order value" : `Available ${page.toLowerCase()} data`} value={primary} icon={page === "Payments" ? IndianRupee : Users} note="Calculated from current records" /><MetricCard title="Orders" value={records.length} icon={PackageOpen} tone="tone-blue" note="Current order records" /><MetricCard title="Delivered" value={delivered} icon={CheckCircle2} tone="tone-green" note="Completed orders" /><MetricCard title="Riders" value={riders.length} icon={Bike} tone="tone-purple" note="Current rider records" /></div>
    <div className="dashboard-grid"><section className="panel performance-panel"><div className="panel-head"><div><h2>{page} · recent order value</h2><p>Daily totals from recorded order creation dates</p></div></div><RevenueChart orders={records} id="genericRevenue" /></section><section className="panel"><div className="panel-head"><div><h2>Data coverage</h2><p>What this prototype can currently read</p></div><CircleHelp size={17} /></div><div className="insight-list"><div><span className="insight-mark">✓</span><span><b>Orders and riders are connected</b><small>Counts update from the API or local demo data.</small></span></div><div><span className="insight-mark insight-blue">i</span><span><b>{page} has no dedicated data endpoint</b><small>This view uses related order records; separate records need a data model.</small></span></div></div></section></div>
    <section className="panel orders-panel"><div className="panel-head"><div><h2>Related order records <span className="count-badge">{visibleOrders.length}</span></h2><p>Search, filter, update status or export the records shown here.</p></div><button className="btn-secondary btn-small" onClick={() => downloadOrders(visibleOrders, page)}><FileText size={14} />Export CSV</button></div><div className="list-toolbar"><div className="filter-tabs">{["All orders", "Active", "Delivered", "Cancelled"].map(status => <button key={status} className={filter === status ? "active" : ""} onClick={() => setFilter(status)}>{status}<span>{status === "All orders" ? records.length : status === "Active" ? records.filter(order => activeStatuses.includes(order.status)).length : records.filter(order => order.status === status).length}</span></button>)}</div><label className="search-field"><Search size={15} /><input placeholder="Search related orders" value={query} onChange={event => setQuery(event.target.value)} /></label></div>{notice && <p className="form-notice" role="status">{notice}</p>}<OrdersTable orders={visibleOrders} onStatusChange={changeStatus} /></section>
  </>;
}

const apiCategories = [
  ["payments", "Payments"],
  ["identity", "Identity / KYC"],
  ["maps", "Maps & location"],
  ["delivery", "Delivery"],
  ["messaging", "Messaging"],
  ["other", "Other"],
];

const featuredIntegrations = [
  {
    id: "google-maps-platform",
    name: "Google Maps Platform",
    category: "maps",
    baseUrl: "https://maps.googleapis.com/maps/api",
    docsUrl: "https://developers.google.com/maps/documentation",
    description: "Add a restricted Google Maps API key to store it encrypted. This app will not load maps or make provider calls automatically.",
  },
  {
    id: "decentro-identity-verification",
    name: "Decentro Identity Verification",
    category: "identity",
    baseUrl: "https://in.decentro.tech",
    docsUrl: "https://docs.decentro.tech/reference/kyc-and-onboarding-api-reference-identities-verification-services-customer-verification-validate-api.md",
    description: "Rider PAN name/DOB comparison, UPI beneficiary check (penny drop), and penniless bank-account verification. Configure a JSON credential bundle; calls require rider consent.",
  },
];

function ApiManagementPage({ apiOnline, onNavigate }) {
  const [integrations, setIntegrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ name: "", category: "payments", baseUrl: "", docsUrl: "", description: "", apiKey: "" });
  const [keyEditorId, setKeyEditorId] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [keySaving, setKeySaving] = useState(false);

  const loadIntegrations = async () => {
    setLoading(true);
    setError("");
    try {
      setIntegrations(await apiRequest("/integrations"));
    } catch (requestError) {
      setError(requestError.message || "Could not load API integrations.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadIntegrations(); }, []);

  const catalogIntegrations = useMemo(() => {
    const additionalIntegrations = integrations.filter(integration =>
      !featuredIntegrations.some(featured => featured.name.toLowerCase() === integration.name.toLowerCase())
    );
    const configuredFeatures = featuredIntegrations.map(featured =>
      integrations.find(integration => integration.name.toLowerCase() === featured.name.toLowerCase()) || featured
    );
    return [...configuredFeatures, ...additionalIntegrations];
  }, [integrations]);

  const openFeaturedSetup = featured => {
    setForm({
      name: featured.name,
      category: featured.category,
      baseUrl: featured.baseUrl,
      docsUrl: featured.docsUrl,
      description: featured.description,
      apiKey: ""
    });
    setFormOpen(true);
    setError("");
    setNotice("");
  };

  const closeForm = () => {
    setFormOpen(false);
    setForm({ name: "", category: "payments", baseUrl: "", docsUrl: "", description: "", apiKey: "" });
  };

  const submitIntegration = async event => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { apiKey, ...metadata } = form;
      const integration = await apiRequest("/integrations", {
        method: "POST",
        body: JSON.stringify(apiKey ? { ...metadata, apiKey } : metadata),
      });
      setIntegrations(current => [integration, ...current]);
      closeForm();
      setNotice(integration.apiKeyConfigured
        ? `${integration.name} added; its ${integration.name === "Decentro Identity Verification" ? "credentials were" : "API key was"} encrypted and saved.`
        : `${integration.name} added to the API catalog.`);
    } catch (requestError) {
      setError(requestError.message || "Could not add this API.");
    } finally {
      setSaving(false);
    }
  };

  const updateForm = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }));

  const saveIntegrationKey = async (event, integration) => {
    event.preventDefault();
    setKeySaving(true);
    setError("");
    setNotice("");
    try {
      const updated = await apiRequest(`/integrations/${encodeURIComponent(integration.id)}/api-key`, {
        method: "PUT",
        body: JSON.stringify({ apiKey: keyInput }),
      });
      setIntegrations(current => current.map(item => item.id === updated.id ? updated : item));
      setKeyInput("");
      setKeyEditorId("");
      setNotice(integration.name === "Decentro Identity Verification"
        ? `${integration.name} credentials were encrypted and saved.`
        : `${integration.name} API key was encrypted and saved.`);
    } catch (requestError) {
      setError(requestError.message || "Could not save this API key.");
    } finally {
      setKeySaving(false);
    }
  };

  return <>
    <div className="page-heading api-page-heading">
      <div><div className="eyebrow"><span className="eyebrow-line" />DEVELOPER TOOLS</div><h1>API management</h1><p>Manage external API integrations and provider keys.</p></div>
      <button className="btn-primary" onClick={() => { if (formOpen) closeForm(); else setFormOpen(true); setError(""); }}><Plus size={15} />Add API</button>
    </div>
    <div className="metrics-grid api-metrics">
      <MetricCard title="External APIs" value={catalogIntegrations.length} icon={Layers3} tone="tone-blue" note="Registered in the catalog" />
      <MetricCard title="API service" value={apiOnline ? "Online" : "Unavailable"} icon={Radio} tone={apiOnline ? "tone-green" : "tone-orange"} note="Backend health status" />
      <MetricCard title="Verification calls" value="Consent-gated" icon={ShieldCheck} tone="tone-purple" note="Riders confirm before provider requests" />
    </div>
    <section className="panel api-ondc-card">
      <div><span className="api-integration-icon"><Layers3 size={17} /></span><span><b>ONDC gateway integration</b><small>Add the authorised gateway, callback endpoints and private keys from the ONDC network settings.</small></span></div>
      <button type="button" className="btn-secondary btn-small" onClick={() => onNavigate?.("ONDC network")}>Configure ONDC gateway <ArrowRight size={14} /></button>
    </section>
    {notice && <p className="api-notice" role="status">{notice}</p>}
    {error && <p className="api-error" role="alert">{error}</p>}
    {formOpen && <form className="panel api-add-form" onSubmit={submitIntegration}>
      <div className="panel-head"><div><h2>Register an external API</h2><p>Add provider details and optionally save its key securely.</p></div><button type="button" className="icon-btn" onClick={closeForm} aria-label="Close API form"><X size={17} /></button></div>
      <div className="api-form-grid">
        <label className="form-label">API name<input name="name" required maxLength={80} value={form.name} onChange={updateForm} placeholder="e.g. Payment provider" /></label>
        <label className="form-label">Category<select name="category" value={form.category} onChange={updateForm}>{apiCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="form-label">Base URL (HTTPS only)<input name="baseUrl" type="url" required pattern="https://.*" title="Use a secure HTTPS URL" maxLength={300} value={form.baseUrl} onChange={updateForm} placeholder="https://api.example.com/v1" /></label>
        <label className="form-label">Documentation URL<input name="docsUrl" type="url" pattern="https://.*" title="Use a secure HTTPS URL" maxLength={300} value={form.docsUrl} onChange={updateForm} placeholder="https://docs.example.com" /></label>
        <label className="form-label api-form-description">Description<input name="description" maxLength={200} value={form.description} onChange={updateForm} placeholder="What this provider is for" /></label>
        <label className="form-label api-form-description">{form.name === "Decentro Identity Verification" ? "Decentro credential bundle JSON (optional)" : "API key (optional)"}<input name="apiKey" type="password" autoComplete="new-password" maxLength={2048} value={form.apiKey} onChange={updateForm} placeholder={form.name === "Decentro Identity Verification" ? '{"client_id":"...","client_secret":"...","accounts_module_secret":"...","core_banking_module_secret":"...","provider_secret":"...","environment":"staging"}' : "Paste provider API key"} /></label>
      </div>
      <div className="api-security-note"><ShieldCheck size={16} /><span><b>Credentials are encrypted at rest</b><small>The backend creates a local encryption key automatically; no .env entry is needed. Decentro bundles use client_id, client_secret, accounts_module_secret, core_banking_module_secret, and provider_secret as needed. Environment defaults to staging; use approved production credentials and set environment to production to go live.</small></span></div>
      <div className="modal-actions"><button type="button" className="btn-secondary" onClick={closeForm}>Cancel</button><button type="submit" className="btn-primary" disabled={saving}>{saving ? "Adding..." : "Add to catalog"} <ArrowRight size={14} /></button></div>
    </form>}
    <section className="panel api-external-panel">
      <div className="panel-head"><div><h2>External API catalog <span className="count-badge">{catalogIntegrations.length}</span></h2><p>Registered integrations appear here automatically after they are added.</p></div><button type="button" className="btn-secondary btn-small" onClick={loadIntegrations} disabled={loading}><RefreshCw size={14} className={loading ? "spin" : ""} />Refresh catalog</button></div>
      {loading ? <p className="api-empty-state">Loading registered APIs...</p>
        : catalogIntegrations.length ? <div className="api-integration-list">{catalogIntegrations.map(integration => <article className="api-integration-card" key={integration.id}>
          <div className="api-integration-top"><span className="api-integration-icon"><Layers3 size={17} /></span><span className="api-integration-title"><b>{integration.name}</b><small>{apiCategories.find(([value]) => value === integration.category)?.[1] || "Other"}</small></span><span className="api-internal-badge">{integration.apiKeyConfigured ? integration.name === "Decentro Identity Verification" ? "Credentials configured" : "Key configured" : "Catalog only"}</span></div>
          <code>{integration.baseUrl}</code>
          {integration.description && <p>{integration.description}</p>}
          {integration.docsUrl && <a href={integration.docsUrl} target="_blank" rel="noopener noreferrer">Documentation <ExternalLink size={13} /></a>}
          {featuredIntegrations.some(featured => featured.id === integration.id)
            ? <button type="button" className="btn-secondary btn-small" onClick={() => openFeaturedSetup(featuredIntegrations.find(featured => featured.id === integration.id))}>Configure</button>
            : <>
              <button type="button" className="btn-secondary btn-small" onClick={() => { setKeyEditorId(integration.id); setKeyInput(""); setError(""); setNotice(""); }}>
                {integration.name === "Decentro Identity Verification"
                  ? integration.apiKeyConfigured ? "Replace credentials" : "Add credentials"
                  : integration.apiKeyConfigured ? "Replace API key" : "Add API key"}
              </button>
              {keyEditorId === integration.id && <form className="api-key-editor" onSubmit={event => saveIntegrationKey(event, integration)}>
                <label className="form-label">{integration.name === "Decentro Identity Verification" ? "New Decentro credential bundle JSON" : "New API key"}<input type="password" autoComplete="new-password" maxLength={2048} value={keyInput} onChange={event => setKeyInput(event.target.value)} required placeholder={integration.name === "Decentro Identity Verification" ? '{"client_id":"...","client_secret":"...","environment":"staging"}' : ""} /></label>
                <div><button type="button" className="btn-secondary btn-small" onClick={() => { setKeyEditorId(""); setKeyInput(""); }}>Cancel</button><button type="submit" className="btn-primary btn-small" disabled={keySaving}>{keySaving ? "Saving..." : integration.name === "Decentro Identity Verification" ? "Save credentials" : "Save key"}</button></div>
              </form>}
            </>}
        </article>)}</div>
          : <p className="api-empty-state">No external APIs registered yet. Add one to create its catalog entry.</p>}
    </section>
  </>;
}

function downloadOrders(orders, page) {
  const columns = ["orderId", "customer", "route", "type", "rider", "amount", "status", "channel"];
  downloadCsv(
    `${page.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-orders.csv`,
    columns,
    orders.map(order => columns.map(column => order[column] ?? ""))
  );
}

function downloadCsv(filename, columns, rows) {
  const escapeCsv = value => `"${String(value ?? "").replaceAll("\"", "\"\"")}"`;
  const csv = [columns.map(escapeCsv).join(","), ...rows.map(row => row.map(escapeCsv).join(","))].join("\r\n");
  const blobUrl = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(blobUrl);
}

export { ApiManagementPage, GenericPage, OnDCPage, Overview, RidersPage, TrackingPage };
