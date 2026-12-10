import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, Bell, Bike, CalendarDays, Check, CheckCircle2, Clock3, FileText, Landmark,
  LogOut, Home, MapPin, PackageCheck, PackageOpen, RefreshCw, ShieldCheck,
  Smartphone, UserRound, Wallet, X, Zap,
} from "lucide-react";
import { apiRequest } from "./api";

const demoRider = {
  name: "Rohan Patil",
  code: "R-0924",
  initials: "RP",
  area: "Bandra, Mumbai",
  status: "Available",
  rating: 4.9,
  deliveries: 14,
  earningsToday: 1248,
};

const emptyRiderProfile = { panNumber: "", panDob: "", paymentMethod: "upi", upiId: "", bankAccountNumber: "", bankIfsc: "" };

const demoOrders = [
  {
    orderId: "TRM-28419",
    customer: "Aarav Mehta",
    route: "Bandra West → BKC, Mumbai",
    type: "Document",
    amount: 149,
    status: "In transit",
    rider: "Rohan Patil",
    channel: "Direct",
  },
];

const feeByType = { Documents: 49, Electronics: 149, Clothing: 79, Parcel: 79, Business: 99, Other: 79 };
const activeStatuses = ["Pickup pending", "Rider assigned", "In transit"];
const demandLevelRank = { low: 0, medium: 1, high: 2 };

function localDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function orderDate(order) {
  if (!order.createdAt) return null;
  const date = new Date(order.createdAt);
  return Number.isNaN(date.getTime()) ? null : date;
}

function readStoredOrder() {
  try {
    const raw = window.localStorage.getItem("trimurya.customer.order");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function persistOrder(order) {
  try {
    window.localStorage.setItem("trimurya.customer.order", JSON.stringify(order));
  } catch {
    // The active order still remains available in component state.
  }
}

function NetworkBadge({ online }) {
  return <span className={`experience-network ${online ? "is-connected" : ""}`}>
    <i />{online ? "Connected" : "Demo mode"}
  </span>;
}

function ExperienceMap() {
  return <div className="map-canvas map-compact">
    <div className="map-street street-a" /><div className="map-street street-b" />
    <div className="map-street street-c" /><div className="map-water" />
    <span className="map-label label-one">PICKUP</span><span className="map-label label-three">DELIVERY</span>
    <div className="map-route" /><div className="map-pin pin-one"><Bike size={13} /></div>
    <div className="map-dest"><MapPin size={14} /></div>
  </div>;
}

function CustomerExperience() {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    customer: "Aarav Mehta",
    phone: "",
    pickup: "Bandra West, Mumbai",
    destination: "",
    type: "Documents",
  });
  const [order, setOrder] = useState(readStoredOrder);
  const [apiOnline, setApiOnline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const fee = feeByType[form.type] || feeByType.Other;
  const total = fee + 5;

  useEffect(() => {
    apiRequest("/health")
      .then(health => setApiOnline(health.database === "connected"))
      .catch(() => setApiOnline(false));
  }, []);

  const refreshOrder = useCallback(async () => {
    if (!order?.orderId || order.orderId.startsWith("DEMO-")) {
      setApiOnline(false);
      return;
    }
    try {
      const results = await apiRequest(`/orders?search=${encodeURIComponent(order.orderId)}`);
      const latest = results.find(item => item.orderId === order.orderId);
      if (latest) {
        setOrder(latest);
        persistOrder(latest);
      }
      setApiOnline(true);
    } catch {
      setApiOnline(false);
    }
  }, [order?.orderId]);

  useEffect(() => {
    if (!order?.orderId) return undefined;
    refreshOrder();
    const timer = window.setInterval(refreshOrder, 10000);
    return () => window.clearInterval(timer);
  }, [order?.orderId, refreshOrder]);

  const showToast = message => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3500);
  };

  const updateForm = (key, value) => setForm(current => ({ ...current, [key]: value }));

  const confirmBooking = async event => {
    event.preventDefault();
    setLoading(true);
    setError("");
    const payload = {
      customer: form.customer.trim(),
      phone: form.phone.trim(),
      route: `${form.pickup.trim()} → ${form.destination.trim()}`,
      type: form.type,
      amount: fee,
      channel: "Direct",
    };
    try {
      const created = await apiRequest("/orders", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setOrder(created);
      persistOrder(created);
      setApiOnline(true);
      showToast(`Delivery ${created.orderId} was saved.`);
    } catch (requestError) {
      if (requestError.status) {
        setError(requestError.message);
        showToast(requestError.message);
        return;
      }
      const localOrder = {
        ...payload,
        orderId: `DEMO-${Date.now().toString().slice(-6)}`,
        status: "Pickup pending",
        rider: "Assigning rider",
        time: new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }),
      };
      setOrder(localOrder);
      setApiOnline(false);
      showToast("API unavailable. This booking is saved in demo mode only.");
    } finally {
      setLoading(false);
    }
    setStep(4);
  };

  const statusIndex = {
    "Pickup pending": 0,
    "Rider assigned": 1,
    "In transit": 2,
    Delivered: 3,
    Cancelled: -1,
  }[order?.status] ?? 0;
  return <div className="experience-wrap">
    <div className="experience-header">
      <div className="brand-lockup"><div className="brand-mark"><span>T</span><i /></div><div className="brand-name">TRIMURYA<span>LOGISTICS</span></div></div>
      <div className="experience-secure"><ShieldCheck size={15} />Secure & reliable</div>
      <NetworkBadge online={apiOnline} />
    </div>
    <div className="customer-layout">
      <div className="customer-copy">
        <span className="eyebrow"><span className="eyebrow-line" />DELIVERY, REIMAGINED</span>
        <h1>{step === 4 ? "Track your delivery." : "Your delivery, your way."}</h1>
        <p>Book a pickup and follow its status as it updates from the delivery network.</p>
        <div className="experience-proof"><div className="proof-avatar-stack"><i>TR</i><b>●</b></div><span><b>Simple, trackable deliveries</b><small>Order status syncs with operations</small></span></div>
      </div>
      <div className="customer-phone">
        <div className="phone-notch" /><div className="phone-status"><span>Trimurya</span><span>●●● ▰</span></div>
        {step < 4 ? <form onSubmit={step === 3 ? confirmBooking : event => { event.preventDefault(); setStep(current => current + 1); }}>
          <div className="phone-back">
            {step > 0 && <button type="button" onClick={() => setStep(current => current - 1)}><ArrowLeft size={18} /></button>}
            <b>{["New delivery", "Pickup & drop-off", "Parcel details", "Review booking"][step]}</b>
            <span>{step + 1} of 4</span>
          </div>
          <div className="phone-progress"><i style={{ width: `${(step + 1) * 25}%` }} /></div>
          {step === 0 && <>
            <div className="phone-title"><div className="phone-greet">Welcome back</div><h2>Where should we<br />send your parcel?</h2></div>
            <div className="phone-map-preview"><ExperienceMap /></div>
            <label className="phone-input"><small>PICKUP LOCATION</small><span><i className="pickup-dot" /><input value={form.pickup} onChange={event => updateForm("pickup", event.target.value)} required /><MapPin size={15} /></span></label>
            <label className="phone-input"><small>DELIVERY ADDRESS</small><span><i className="drop-dot" /><input value={form.destination} onChange={event => updateForm("destination", event.target.value)} placeholder="Enter delivery address" required /><MapPin size={15} /></span></label>
            <div className="phone-section-title">Package type</div>
            <div className="parcel-options">{["Documents", "Parcel", "Business"].map(type => <button type="button" key={type} className={form.type === type ? "chosen" : ""} onClick={() => updateForm("type", type)}><FileText size={17} /><span>{type}</span><small>From ₹{feeByType[type]}</small></button>)}</div>
          </>}
          {step === 1 && <>
            <div className="phone-form-title"><h2>Who should we<br />contact?</h2><p>We use this to identify and update you about your delivery.</p></div>
            <label className="phone-input"><small>CUSTOMER NAME</small><span><UserRound size={15} /><input value={form.customer} onChange={event => updateForm("customer", event.target.value)} required /></span></label>
            <label className="phone-input"><small>PHONE NUMBER</small><span><Smartphone size={15} /><input type="tel" value={form.phone} onChange={event => updateForm("phone", event.target.value)} placeholder="Optional" /></span></label>
            <div className="summary-route"><div><i className="pickup-dot" /><span><small>PICKUP</small><b>{form.pickup}</b></span></div><div><i className="drop-dot" /><span><small>DELIVER TO</small><b>{form.destination}</b></span></div></div>
          </>}
          {step === 2 && <>
            <div className="phone-form-title"><h2>Tell us about<br />your parcel</h2><p>Select a package category for your delivery.</p></div>
            <div className="phone-field"><small>PACKAGE CATEGORY</small><div className="phone-choice-grid">{["Documents", "Electronics", "Clothing", "Other"].map(type => <button type="button" key={type} className={form.type === type ? "chosen" : ""} onClick={() => updateForm("type", type)}>{type}</button>)}</div></div>
            <div className="delivery-choice"><div className="chosen"><Zap size={17} /><span><b>Standard delivery</b><small>Tracked delivery service</small></span><b>₹{fee}</b></div></div>
            <div className="summary-lines"><div><span>Delivery fee · {form.type}</span><b>₹{fee}.00</b></div><div><span>Platform fee</span><b>₹5.00</b></div><div className="total-line"><span>Total payable</span><b>₹{total}.00</b></div></div>
          </>}
          {step === 3 && <>
            <div className="phone-confirm-icon"><PackageCheck size={25} /></div>
            <div className="phone-form-title summary-title"><h2>Review booking</h2><p>Confirm these details to create your delivery.</p></div>
            <div className="summary-route"><div><i className="pickup-dot" /><span><small>PICKUP</small><b>{form.pickup}</b></span></div><div><i className="drop-dot" /><span><small>DELIVER TO</small><b>{form.destination}</b></span></div></div>
            <div className="summary-lines"><div><span>Customer</span><b>{form.customer}</b></div><div><span>Package · {form.type}</span><b>₹{fee}.00</b></div><div><span>Platform fee</span><b>₹5.00</b></div><div className="total-line"><span>Total payable</span><b>₹{total}.00</b></div></div>
          </>}
          {error && <span className="otp-error">{error}</span>}
          <div className="phone-bottom"><button className="phone-cta" disabled={loading}>{loading ? "Saving…" : step === 3 ? `Book delivery · ₹${total}` : "Continue"} <ArrowRight size={16} /></button></div>
          <div className="phone-nav"><span className={step === 0 ? "selected" : ""}><Home size={17} />Book</span><span><PackageOpen size={17} />Activity</span><span><UserRound size={17} />Account</span></div>
        </form> : <div className="customer-tracking">
          <div className="phone-back"><button onClick={() => setStep(0)}><ArrowLeft size={18} /></button><b>Track delivery</b><NetworkBadge online={apiOnline} /></div>
          {order ? <>
            <div className="tracking-phone-map"><ExperienceMap /><span className="eta-bubble">{order.orderId}</span></div>
            <div className="tracking-card">
              <span className="status-kicker"><i />{order.status?.toUpperCase() || "ORDER RECEIVED"}</span>
              <h2>{order.status === "Delivered" ? "Delivery complete" : order.status === "Cancelled" ? "Delivery cancelled" : "Your delivery status"}</h2>
              <p>{order.customer} · {order.route}</p>
              <div className="tracking-rider-card"><div className="rider-avatar">{order.rider && order.rider !== "Assigning rider" ? order.rider.split(" ").map(part => part[0]).join("").slice(0, 2).toUpperCase() : "—"}</div><span><b>{order.rider || "Assigning rider"}</b><small>{order.orderId} · {order.type}</small></span></div>
              <div className="track-steps">{["Booking received", "Rider assigned", "In transit", "Delivered"].map((label, index) => <div key={label} className={index < statusIndex ? "done" : index === statusIndex ? "current" : ""}><i>{index < statusIndex && <Check size={10} />}</i><span>{label}</span></div>)}</div>
            </div>
            <button className="btn-secondary full-width" onClick={refreshOrder}>Refresh status</button>
          </> : <div className="offline-card"><PackageOpen size={32} /><h3>No delivery yet</h3><p>Create a booking to see its live status here.</p><button className="phone-cta" onClick={() => setStep(0)}>Book a delivery <ArrowRight size={16} /></button></div>}
          <div className="phone-nav"><span><Home size={17} />Book</span><span className="selected"><PackageOpen size={17} />Activity</span><span><UserRound size={17} />Account</span></div>
        </div>}
        <div className="phone-home-indicator" />
      </div>
      <div className="customer-trust"><div><ShieldCheck size={17} /><span><b>Order records persist</b><small>When the API is connected</small></span></div><div><Clock3 size={17} /><span><b>Status updates</b><small>Refreshes from the API</small></span></div><div><PackageOpen size={17} /><span><b>Demo mode available</b><small>Offline previews stay usable</small></span></div></div>
    </div>
    {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
  </div>;
}

function AcceptedDeliveryCard({ order, onTransition, loading }) {
  const isComplete = order.status === "Delivered";
  const isInTransit = order.status === "In transit";
  return <div className="accepted-card">
    <div className="accepted-check">{isComplete ? <CheckCircle2 size={20} /> : <MapPin size={19} />}</div>
    <span className="request-label"><span />{isComplete ? "DELIVERY COMPLETE" : isInTransit ? "DELIVERY IN PROGRESS" : "ASSIGNED DELIVERY"}</span>
    <h3>{isComplete ? "Delivery complete" : isInTransit ? "On the way to customer" : "Head to the pickup"}</h3>
    <p>{order.customer} · {order.orderId}</p>
    <small className="flow-detail">{order.route} · {order.type}</small>
    <div className="route-instructions"><span><MapPin size={14} /></span><b>{order.route}</b><small>{order.status}</small></div>
    {!isComplete && <button className="rider-primary-btn" disabled={loading} onClick={() => onTransition(isInTransit ? "Delivered" : isAssigned(order.status) ? "In transit" : "Rider assigned")}>
      {loading ? "Updating…" : isInTransit ? "Mark delivered" : isAssigned(order.status) ? "Confirm pickup" : "Accept delivery"} <ArrowRight size={16} />
    </button>}
  </div>;
}

function isAssigned(status) {
  return status === "Rider assigned";
}

function RiderExperience({ riderCode: authenticatedRiderCode, onLogout }) {
  const configuredCode = import.meta.env.VITE_RIDER_CODE || "";
  const [activeTab, setActiveTab] = useState("Home");
  const [demandMapOpen, setDemandMapOpen] = useState(false);
  const [selectedDemandArea, setSelectedDemandArea] = useState("");
  const [selectedSlotDate, setSelectedSlotDate] = useState(() => localDateKey(new Date()));
  const [earningsRange, setEarningsRange] = useState("Day");
  const [riders, setRiders] = useState([demoRider]);
  const [orders, setOrders] = useState(demoOrders);
  const [riderCode, setRiderCode] = useState(() => {
    if (authenticatedRiderCode) return authenticatedRiderCode;
    try {
      return window.localStorage.getItem("trimurya.rider.code") || configuredCode || demoRider.code;
    } catch {
      return configuredCode || demoRider.code;
    }
  });
  const [apiOnline, setApiOnline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [availabilityUpdating, setAvailabilityUpdating] = useState(false);
  const [profileForm, setProfileForm] = useState(emptyRiderProfile);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [panConsent, setPanConsent] = useState(false);
  const [upiConsent, setUpiConsent] = useState(false);
  const [bankConsent, setBankConsent] = useState(false);
  const [panVerification, setPanVerification] = useState(null);
  const [upiVerification, setUpiVerification] = useState(null);
  const [bankVerification, setBankVerification] = useState(null);
  const [bankLookup, setBankLookup] = useState(null);
  const bankLookupRequest = useRef(0);
  const [lastChecked, setLastChecked] = useState(null);
  const [toast, setToast] = useState("");
  const slotDays = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + index);
    return date;
  }), []);

  const refreshData = useCallback(async () => {
    try {
      const [riderData, orderData] = await Promise.all([apiRequest("/riders"), apiRequest("/orders")]);
      if (riderData.length === 0) {
        setRiders([demoRider]);
        setOrders(orderData.length ? orderData : demoOrders);
        setApiOnline(false);
        return;
      }
      setRiders(riderData);
      setOrders(orderData);
      setRiderCode(current => authenticatedRiderCode || (riderData.some(rider => rider.code === current) ? current : riderData[0]?.code || current));
      setApiOnline(true);
    } catch (requestError) {
      if (requestError.status) showToast(requestError.message);
      setApiOnline(false);
    } finally {
      setLastChecked(new Date());
    }
  }, []);

  useEffect(() => {
    refreshData();
    const timer = window.setInterval(refreshData, 30000);
    return () => window.clearInterval(timer);
  }, [refreshData]);

  const rider = riders.find(item => item.code === riderCode);
  const riderName = String(rider?.name || "").trim();
  const greetingName = !riderName || /^\+?[\d\s()-]+$/.test(riderName) ? "Rider" : riderName.split(/\s+/)[0];
  const activeOrder = useMemo(() => {
    if (!rider) return null;
    return orders.find(order => order.rider === rider.name && activeStatuses.includes(order.status)) || null;
  }, [orders, rider]);
  const riderOrders = rider ? orders.filter(order => order.rider === rider.name) : [];
  const activeRiderOrders = riderOrders.filter(order => activeStatuses.includes(order.status));
  const demandAreas = useMemo(() => {
    const areaCounts = new Map();
    orders.filter(order => activeStatuses.includes(order.status)).forEach(order => {
      const [origin = "Service area", destination = ""] = String(order.route || "").split("→");
      const area = origin.trim().split(",")[0] || "Service area";
      const city = destination.split(",").slice(1).join(",").trim();
      const name = city ? `${area}, ${city}` : area;
      areaCounts.set(name, (areaCounts.get(name) || 0) + 1);
    });
    const positions = [
      { left: 16, top: 24 }, { left: 51, top: 17 }, { left: 81, top: 35 },
      { left: 37, top: 49 }, { left: 66, top: 66 }, { left: 15, top: 78 },
      { left: 88, top: 78 }, { left: 48, top: 87 },
    ];
    return [...areaCounts.entries()]
      .map(([name, count]) => ({
        name,
        count,
        level: count >= 4 ? "high" : count >= 2 ? "medium" : "low",
      }))
      .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name))
      .slice(0, positions.length)
      .map((area, index) => ({ ...area, ...positions[index] }));
  }, [orders]);
  const overallDemandLevel = demandAreas.reduce(
    (highest, area) => demandLevelRank[area.level] > demandLevelRank[highest] ? area.level : highest,
    "low"
  );
  const selectedArea = demandAreas.find(area => area.name === selectedDemandArea) || demandAreas[0];
  const pendingOrder = useMemo(() => orders.find(order =>
    order.status === "Pickup pending" && ["", "Assigning rider", undefined, null].includes(order.rider)
  ), [orders]);
  const displayOrder = activeOrder || (rider?.status === "Available" ? pendingOrder : null);
  const isOnline = rider ? rider.status !== "Offline" : false;
  const deliveredOrders = rider ? orders.filter(order => order.rider === rider.name && order.status === "Delivered") : [];
  const earningsStart = new Date();
  earningsStart.setHours(0, 0, 0, 0);
  if (earningsRange === "Week") earningsStart.setDate(earningsStart.getDate() - 6);
  const earningsOrders = deliveredOrders.filter(order => {
    const date = orderDate(order);
    return date && date >= earningsStart && date <= new Date();
  });
  const earningsOrderValue = earningsOrders.reduce((sum, order) => sum + Number(order.amount || 0), 0);

  const showToast = useCallback(message => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3500);
  }, []);

  useEffect(() => {
    if (!authenticatedRiderCode) return undefined;
    let active = true;
    setProfileLoading(true);
    apiRequest("/auth/rider/profile")
      .then(profile => {
        if (active) setProfileForm({ ...emptyRiderProfile, ...profile });
      })
      .catch(requestError => {
        if (active) showToast(requestError.message || "Could not load your profile details.");
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => { active = false; };
  }, [authenticatedRiderCode, showToast]);

  const saveProfileDetails = async event => {
    event.preventDefault();
    setProfileSaving(true);
    try {
      const { panDob, ...profileDetails } = profileForm;
      const savedProfile = await apiRequest("/auth/rider/profile", {
        method: "PATCH",
        body: JSON.stringify(profileDetails),
      });
      setProfileForm({ ...emptyRiderProfile, ...savedProfile, panDob });
      showToast("Profile details saved.");
    } catch (requestError) {
      showToast(requestError.message || "Could not save your profile details.");
    } finally {
      setProfileSaving(false);
    }
  };

  const updateProfileField = (field, value) => {
    setProfileForm(current => ({ ...current, [field]: value }));
    if (field === "panNumber" || field === "panDob") {
      setPanConsent(false);
      setPanVerification(null);
    }
    if (field === "upiId") {
      setUpiConsent(false);
      setUpiVerification(null);
    }
    if (field === "bankAccountNumber" || field === "bankIfsc") {
      setBankConsent(false);
      setBankVerification(null);
    }
    if (field === "bankIfsc") {
      bankLookupRequest.current += 1;
      setBankLookup(null);
    }
  };
  const panNumberIsValid = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(profileForm.panNumber || "").trim().toUpperCase());
  const upiIdIsValid = /^[^\s@]+@[^\s@]+$/.test(profileForm.upiId);
  const bankAccountIsValid = /^[0-9]{6,18}$/.test(profileForm.bankAccountNumber);
  const bankIfscIsValid = /^[A-Z]{4}0[A-Z0-9]{6}$/.test(profileForm.bankIfsc);

  const choosePaymentMethod = paymentMethod => {
    setProfileForm(current => ({
      ...current,
      paymentMethod,
      ...(paymentMethod === "upi" ? { bankAccountNumber: "", bankIfsc: "" } : { upiId: "" }),
    }));
    setUpiConsent(false);
    setUpiVerification(null);
    setBankConsent(false);
    setBankVerification(null);
    bankLookupRequest.current += 1;
    setBankLookup(null);
  };

  const verifyPan = async () => {
    setPanVerification({ loading: true });
    try {
      const result = await apiRequest("/verification/pan", {
        method: "POST",
        body: JSON.stringify({ panNumber: profileForm.panNumber, dateOfBirth: profileForm.panDob, consent: true }),
      });
      setPanVerification(result);
    } catch (requestError) {
      setPanVerification({ error: requestError.message || "PAN verification could not be completed." });
    }
  };

  const verifyUpi = async () => {
    setUpiVerification({ loading: true });
    try {
      const result = await apiRequest("/verification/upi", {
        method: "POST",
        body: JSON.stringify({ upiId: profileForm.upiId, consent: true }),
      });
      setUpiVerification(result);
    } catch (requestError) {
      setUpiVerification({ error: requestError.message || "UPI verification could not be completed." });
    }
  };

  const verifyBankAccount = async () => {
    setBankVerification({ loading: true });
    try {
      const result = await apiRequest("/verification/bank-account", {
        method: "POST",
        body: JSON.stringify({ accountNumber: profileForm.bankAccountNumber, ifsc: profileForm.bankIfsc, consent: true }),
      });
      setBankVerification(result);
    } catch (requestError) {
      setBankVerification({ error: requestError.message || "Bank account verification could not be completed." });
    }
  };

  const lookupBankName = async () => {
    if (!bankIfscIsValid) return;
    const requestId = ++bankLookupRequest.current;
    setBankLookup({ loading: true });
    try {
      const result = await apiRequest(`/verification/ifsc/${encodeURIComponent(profileForm.bankIfsc.toUpperCase())}`);
      if (requestId === bankLookupRequest.current) setBankLookup(result);
    } catch (requestError) {
      if (requestId === bankLookupRequest.current) {
        setBankLookup({ error: requestError.message || "Bank name could not be looked up." });
      }
    }
  };

  const logout = async () => {
    try {
      await onLogout?.();
    } catch {
      showToast("Couldn't connect to the server. You are still signed in.");
    }
  };

  const chooseRider = event => {
    const nextCode = event.target.value;
    setRiderCode(nextCode);
    try {
      window.localStorage.setItem("trimurya.rider.code", nextCode);
    } catch {
      showToast("Rider selection will reset when this tab closes.");
    }
  };

  const updateRiderStatus = async status => {
    if (!rider) return;
    setRiders(current => current.map(item => item.code === rider.code ? { ...item, status } : item));
    if (!apiOnline) {
      showToast("Demo mode: availability is only saved in this session.");
      return;
    }
    setAvailabilityUpdating(true);
    try {
      await apiRequest(`/riders/${encodeURIComponent(rider.code)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      showToast(`Availability changed to ${status}.`);
    } catch (requestError) {
      if (requestError.status) {
        setRiders(current => current.map(item => item.code === rider.code ? { ...item, status: rider.status } : item));
        showToast(requestError.message);
        return;
      }
      setApiOnline(false);
      showToast("Could not sync availability; showing the session-only demo state.");
    } finally {
      setAvailabilityUpdating(false);
    }
  };

  const transitionOrder = async nextStatus => {
    if (!displayOrder || !rider) return;
    setLoading(true);
    const updated = { ...displayOrder, status: nextStatus, rider: rider.name };
    setOrders(current => [updated, ...current.filter(order => order.orderId !== updated.orderId)]);
    if (!apiOnline) {
      showToast("Demo mode: this order update is only saved in this session.");
      setLoading(false);
      return;
    }
    try {
      const saved = await apiRequest(`/orders/${encodeURIComponent(displayOrder.orderId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus, rider: rider.name }),
      });
      setOrders(current => [saved, ...current.filter(order => order.orderId !== saved.orderId)]);
      if (nextStatus === "Delivered") {
        await apiRequest(`/riders/${encodeURIComponent(rider.code)}`, {
          method: "PATCH",
          body: JSON.stringify({ status: "Available" }),
        });
        setRiders(current => current.map(item => item.code === rider.code ? { ...item, status: "Available" } : item));
      } else {
        await apiRequest(`/riders/${encodeURIComponent(rider.code)}`, {
          method: "PATCH",
          body: JSON.stringify({ status: "On delivery" }),
        });
        setRiders(current => current.map(item => item.code === rider.code ? { ...item, status: "On delivery" } : item));
      }
      showToast(nextStatus === "Delivered" ? "Delivery marked complete." : "Order status updated.");
    } catch (requestError) {
      if (requestError.status) {
        setOrders(current => [displayOrder, ...current.filter(order => order.orderId !== displayOrder.orderId)]);
        showToast(requestError.message);
        return;
      }
      setApiOnline(false);
      showToast("Could not sync this update; showing the session-only demo state.");
    } finally {
      setLoading(false);
      refreshData();
    }
  };

  const toggleAvailability = () => updateRiderStatus(isOnline ? "Offline" : "Available");
  const lastCheckedLabel = lastChecked
    ? lastChecked.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
    : "Checking now";

  return <div className="rider-app-page">
    <div className="rider-phone">
      <div className="phone-notch rider-notch" /><div className="rider-phone-status"><span>Trimurya</span><NetworkBadge online={apiOnline} /></div>
      <div className="rider-app-head"><div className="brand-lockup brand-small"><div className="brand-mark"><span>T</span><i /></div><div className="brand-name">TRIMURYA<span>LOGISTICS</span></div></div><div className="rider-head-actions">
        {rider && <button type="button" className={`rider-top-availability ${isOnline ? "is-online" : "is-offline"}`} onClick={toggleAvailability} disabled={Boolean(activeOrder) || availabilityUpdating} aria-label={`Rider status: ${isOnline ? "Online" : "Offline"}`} title={activeOrder ? "Complete your current delivery before changing status" : "Toggle online/offline"}>
          <span className="rider-top-status-dot" /><b>{isOnline ? "ONLINE" : "OFFLINE"}</b>
        </button>}
      </div></div>
      {!authenticatedRiderCode && riders.length > 1 && <label className="rider-picker">Rider profile<select value={rider?.code || ""} onChange={chooseRider}>{riders.map(item => <option key={item.code} value={item.code}>{item.name} · {item.code}</option>)}</select></label>}
      {rider ? <>
        {activeTab === "Home" && <div className="rider-tab-screen">
          <div className="rider-welcome">
            <span>RIDER HOME · {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })}</span>
            <h2>Namaste, {greetingName}</h2>
            <p>{isOnline ? "You're online and ready for nearby deliveries." : "Go online when you're ready to receive deliveries."}</p>
          </div>
          <button type="button" className={`rider-live-demand demand-${overallDemandLevel}`} onClick={() => setDemandMapOpen(true)} aria-label={`Explore ${overallDemandLevel} demand map`}>
            <span className="rider-live-demand-copy">
              <span className="rider-live-demand-tag"><i />LIVE DEMAND</span>
              <b>Demand near you</b>
              <small>Open the map to see busy pickup areas nearby.</small>
              <span className="rider-live-demand-link">Explore demand map <ArrowRight size={12} /></span>
            </span>
            <span className="rider-demand-radar" aria-hidden="true">
              <i className="radar-ring radar-ring-outer" /><i className="radar-ring radar-ring-middle" /><i className="radar-ring radar-ring-inner" />
              <i className="radar-marker"><MapPin size={17} /></i>
            </span>
          </button>
          <section className="rider-nearby-orders">
            <div className="rider-nearby-head">
              <span className="rider-nearby-icon"><Bell size={16} /></span>
              <span className="rider-nearby-copy"><b>Nearby orders</b><small>{displayOrder ? "Delivery requests are available" : "No order available nearby"}</small></span>
              <button type="button" onClick={refreshData} aria-label="Refresh nearby orders"><RefreshCw size={12} />Refresh</button>
            </div>
            <div className="rider-nearby-meta">Auto-checks every 30 seconds · Last checked {lastCheckedLabel}</div>
            {displayOrder
              ? <AcceptedDeliveryCard order={displayOrder} loading={loading} onTransition={transitionOrder} />
              : <div className="rider-nearby-empty">
                <span><CheckCircle2 size={16} /></span>
                <div><b>You're all caught up</b><small>New delivery requests will appear here.</small></div>
              </div>}
          </section>
        </div>}
        {activeTab === "Slots" && <div className="rider-tab-screen">
          <div className="rider-tab-heading"><span>PLAN YOUR AVAILABILITY</span><h2>Delivery slots</h2><p>Choose a day to check its available shifts.</p></div>
          <div className="rider-slot-week" aria-label="Select a day">
            {slotDays.map((date, index) => {
              const dateKey = localDateKey(date);
              return <button type="button" key={dateKey} className={selectedSlotDate === dateKey ? "active" : ""} aria-pressed={selectedSlotDate === dateKey} onClick={() => setSelectedSlotDate(dateKey)}>
                <span>{index === 0 ? "Today" : date.toLocaleDateString("en-IN", { weekday: "short" })}</span><b>{date.getDate()}</b>
              </button>;
            })}
          </div>
          <div className="rider-slot-empty">
            <span><CalendarDays size={21} /></span>
            <h3>No slot available</h3>
            <p>There are no delivery slots listed for {new Date(`${selectedSlotDate}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}.</p>
            <small>Slot availability and booking are not connected yet.</small>
          </div>
        </div>}
        {activeTab === "Earnings" && <div className="rider-tab-screen">
          <div className="rider-tab-heading"><span>DELIVERY PERFORMANCE</span><h2>Earnings</h2><p>Completed delivery totals from your order records.</p></div>
          <div className="rider-earnings-range" role="group" aria-label="Earnings date range">
            {["Day", "Week"].map(range => <button type="button" key={range} className={earningsRange === range ? "active" : ""} aria-pressed={earningsRange === range} onClick={() => setEarningsRange(range)}>{range}</button>)}
          </div>
          <div className="rider-summary-grid">
            <article><span>Completed orders</span><b>{earningsOrders.length}</b><small>{earningsRange === "Day" ? "Order date: today" : "Order date: last 7 days"}</small></article>
            <article><span>Active orders</span><b>{activeRiderOrders.length}</b><small>Assigned or in transit</small></article>
            <article><span>Total deliveries</span><b>{Number(rider.deliveries || deliveredOrders.length).toLocaleString("en-IN")}</b><small>On your rider profile</small></article>
            <article><span>Delivered order value</span><b>₹{earningsOrderValue.toLocaleString("en-IN")}</b><small>Order amounts, not rider payout</small></article>
          </div>
          <p className="rider-earnings-disclaimer">Order amounts are shown for reference. Rider earnings and payouts are not tracked yet.</p>
          <div className="rider-tab-subheading"><h3>Settlement history</h3><span>Not connected</span></div>
          <div className="rider-settlement-empty"><Wallet size={19} /><p>Settlement records will appear here once payout tracking is available.</p></div>
          <div className="rider-tab-subheading"><h3>Recent completed orders</h3><span>{deliveredOrders.length}</span></div>
          {deliveredOrders.length ? <div className="rider-order-list">{deliveredOrders.map(order => <article className="rider-order-row" key={order.orderId}>
            <div className="rider-order-row-top"><b>{order.orderId}</b><span className="rider-order-status">{order.status}</span></div>
            <strong>{order.customer || "Customer"}</strong><p>{order.route || "Route not provided"}</p>
            <div className="rider-order-row-bottom"><span>{order.type || "Delivery"}</span><b>₹{Number(order.amount || 0).toLocaleString("en-IN")}</b></div>
          </article>)}</div> : <div className="rider-empty-state"><PackageCheck size={28} /><h3>No completed deliveries yet</h3><p>Completed orders and their value will be summarized here.</p></div>}
        </div>}
        {activeTab === "Profile" && <div className="rider-tab-screen">
          <div className="rider-profile-card">
            <div className="rider-profile-avatar">{rider.initials || rider.name.split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase()}</div>
            <h2>{rider.name}</h2><p>{rider.code}</p>
          </div>
          <div className="rider-profile-details">
            <div><span>Mobile number</span><b>{rider.phone || "Not provided"}</b></div>
            <div><span>Service area</span><b>{rider.area || "Not provided"}</b></div>
            <div><span>Vehicle</span><b>{rider.vehicle || "Not provided"}</b></div>
            <div><span>Rating</span><b>{Number(rider.rating || 0).toFixed(1)} / 5</b></div>
            <div><span>Deliveries</span><b>{Number(rider.deliveries || 0).toLocaleString("en-IN")}</b></div>
          </div>
          <form className="rider-profile-edit-form" onSubmit={saveProfileDetails}>
            <section className="rider-profile-section">
              <div className="rider-profile-section-heading"><span>IDENTITY</span><h3>PAN verification</h3></div>
              <div className="rider-profile-details rider-profile-edit-details">
                <label htmlFor="rider-pan-number"><span>PAN number</span><input id="rider-pan-number" type="text" maxLength={10} pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" title="PAN format: 5 letters, 4 digits, and 1 letter" autoComplete="off" value={profileForm.panNumber || ""} aria-invalid={Boolean(profileForm.panNumber) && !panNumberIsValid} onChange={event => updateProfileField("panNumber", event.target.value.toUpperCase())} disabled={!authenticatedRiderCode || profileLoading || profileSaving || panVerification?.loading} /></label>
                <label htmlFor="rider-pan-dob"><span>Date of birth</span><input id="rider-pan-dob" type="date" autoComplete="bday" value={profileForm.panDob || ""} onChange={event => updateProfileField("panDob", event.target.value)} disabled={!authenticatedRiderCode || profileLoading || profileSaving || panVerification?.loading} /></label>
              </div>
              <p className={`rider-pan-validation ${!profileForm.panNumber ? "is-neutral" : panNumberIsValid ? "is-valid" : "is-invalid"}`} role="status" aria-live="polite">
                {!profileForm.panNumber
                  ? "Enter your PAN and date of birth. Your rider profile name will be compared during verification."
                  : panNumberIsValid
                    ? "PAN format is valid. Verification compares your rider profile name and date of birth."
                    : "Invalid PAN format. Use 5 letters, 4 digits, and 1 letter."}
              </p>
              <p className="rider-lookup-note">Date of birth is only sent when you consent to PAN verification; it is not saved in your profile.</p>
              <label className="rider-verification-consent"><input type="checkbox" checked={panConsent} onChange={event => setPanConsent(event.target.checked)} disabled={!authenticatedRiderCode || profileLoading || profileSaving || panVerification?.loading} /><span>I consent to sending my PAN, rider profile name, and date of birth to Decentro for verification.</span></label>
              <button type="button" className="rider-verify-button" onClick={verifyPan} disabled={!authenticatedRiderCode || !panNumberIsValid || !profileForm.panDob || !panConsent || panVerification?.loading}>
                {panVerification?.loading ? "Verifying PAN..." : "Verify PAN"}
              </button>
              {panVerification && <p className={`rider-verification-status ${panVerification.error || panVerification.valid === false || panVerification.nameMatched === false || panVerification.dateOfBirthMatched === false ? "is-error" : "is-success"}`} role="status" aria-live="polite">
                {panVerification.loading ? "Checking PAN with Decentro..." : panVerification.error
                  ? panVerification.error
                  : panVerification.valid
                    ? `PAN is valid. Name ${panVerification.nameMatched ? "matched" : "did not match"}; date of birth ${panVerification.dateOfBirthMatched ? "matched" : "did not match"}.`
                    : "PAN or supplied details could not be verified."}
              </p>}
            </section>
            <section className="rider-profile-section">
              <div className="rider-profile-section-heading"><span>PAYOUT PREFERENCE</span><h3>Payment details</h3></div>
              <div className="rider-payment-method" role="group" aria-label="Choose a payment method">
                <button type="button" className={profileForm.paymentMethod === "upi" ? "active" : ""} aria-pressed={profileForm.paymentMethod === "upi"} onClick={() => choosePaymentMethod("upi")} disabled={!authenticatedRiderCode || profileLoading || profileSaving}>
                  <Smartphone size={16} /><span>UPI</span>
                </button>
                <button type="button" className={profileForm.paymentMethod === "bank" ? "active" : ""} aria-pressed={profileForm.paymentMethod === "bank"} onClick={() => choosePaymentMethod("bank")} disabled={!authenticatedRiderCode || profileLoading || profileSaving}>
                  <Landmark size={16} /><span>Bank account</span>
                </button>
              </div>
              {profileForm.paymentMethod === "upi"
                ? <div className="rider-payment-fields rider-profile-details rider-profile-edit-details">
                  <label htmlFor="rider-upi-id"><span>UPI ID / VPA</span><input id="rider-upi-id" type="text" maxLength={150} autoCapitalize="none" autoComplete="off" pattern="[^\s@]+@[^\s@]+" title="Enter a UPI ID such as name@bank" value={profileForm.upiId || ""} aria-invalid={Boolean(profileForm.upiId) && !upiIdIsValid} onChange={event => updateProfileField("upiId", event.target.value)} disabled={!authenticatedRiderCode || profileLoading || profileSaving || upiVerification?.loading} /></label>
                  <div className="rider-verification-result"><span>Account holder name</span><b>{upiVerification?.beneficiaryName || (upiVerification?.valid === false ? "Not found" : "Not checked")}</b></div>
                  <label className="rider-verification-consent"><input type="checkbox" checked={upiConsent} onChange={event => setUpiConsent(event.target.checked)} disabled={!authenticatedRiderCode || profileLoading || profileSaving || upiVerification?.loading} /><span>I authorize a UPI penny-drop verification. A small transaction may be sent.</span></label>
                  <button type="button" className="rider-verify-button" onClick={verifyUpi} disabled={!authenticatedRiderCode || !upiIdIsValid || !upiConsent || upiVerification?.loading}>
                    {upiVerification?.loading ? "Verifying UPI..." : "Verify UPI ID"}
                  </button>
                  {upiVerification && <p className={`rider-verification-status ${upiVerification.error || upiVerification.valid === false ? "is-error" : "is-success"}`} role="status" aria-live="polite">
                    {upiVerification.loading ? "Checking UPI with Decentro..." : upiVerification.error
                      ? upiVerification.error
                      : upiVerification.valid ? "UPI ID verified." : "This UPI ID could not be verified."}
                  </p>}
                </div>
                : <div className="rider-payment-fields rider-profile-details rider-profile-edit-details">
                  <label htmlFor="rider-bank-account"><span>Bank account number</span><input id="rider-bank-account" type="text" inputMode="numeric" maxLength={18} pattern="[0-9]{6,18}" autoComplete="off" value={profileForm.bankAccountNumber || ""} aria-invalid={Boolean(profileForm.bankAccountNumber) && !bankAccountIsValid} onChange={event => updateProfileField("bankAccountNumber", event.target.value)} disabled={!authenticatedRiderCode || profileLoading || profileSaving || bankVerification?.loading} /></label>
                  <label htmlFor="rider-bank-ifsc"><span>IFSC code</span><input id="rider-bank-ifsc" type="text" maxLength={11} pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" autoCapitalize="characters" autoComplete="off" value={profileForm.bankIfsc || ""} aria-invalid={Boolean(profileForm.bankIfsc) && !bankIfscIsValid} onChange={event => updateProfileField("bankIfsc", event.target.value.toUpperCase())} onBlur={lookupBankName} disabled={!authenticatedRiderCode || profileLoading || profileSaving || bankVerification?.loading} /></label>
                  <div className="rider-verification-result"><span>Account holder name</span><b>{bankVerification?.beneficiaryName || (bankVerification?.valid === false ? "Not found" : "Not checked")}</b></div>
                  <div className="rider-verification-result"><span>Bank name</span><b>{bankLookup?.loading ? "Looking up..." : bankLookup?.bankName || (bankLookup?.error ? "Not found" : "Not checked")}</b></div>
                  {bankLookup?.error && <p className="rider-verification-status is-error" role="status">{bankLookup.error}</p>}
                  <label className="rider-verification-consent"><input type="checkbox" checked={bankConsent} onChange={event => setBankConsent(event.target.checked)} disabled={!authenticatedRiderCode || profileLoading || profileSaving || bankVerification?.loading} /><span>I consent to sharing my bank account and IFSC with Decentro for penniless verification. Provider fees may apply.</span></label>
                  <button type="button" className="rider-verify-button" onClick={verifyBankAccount} disabled={!authenticatedRiderCode || !bankAccountIsValid || !bankIfscIsValid || !bankConsent || bankVerification?.loading}>
                    {bankVerification?.loading ? "Verifying account..." : "Verify bank account"}
                  </button>
                  {bankVerification && <p className={`rider-verification-status ${bankVerification.error || bankVerification.valid === false ? "is-error" : "is-success"}`} role="status" aria-live="polite">
                    {bankVerification.loading ? "Checking bank account with Decentro..." : bankVerification.error
                      ? bankVerification.error
                      : bankVerification.valid ? "Bank account verified." : "This bank account could not be verified."}
                  </p>}
                </div>}
            </section>
            {authenticatedRiderCode
              ? <button className="rider-profile-save" type="submit" disabled={profileLoading || profileSaving}>{profileSaving ? "Saving details..." : "Save details"}</button>
              : <p className="rider-profile-edit-hint">Sign in as a rider to edit and save these details.</p>}
          </form>
          {onLogout && <button className="rider-profile-logout" onClick={logout}><LogOut size={15} />Log out</button>}
        </div>}
      </> : <div className="offline-card"><h3>No rider profile found</h3><p>Connect the API and add a rider record to use this screen.</p></div>}
      <div className="rider-bottom-nav">{[["Home", Home], ["Slots", CalendarDays], ["Earnings", Wallet], ["Profile", UserRound]].map(([label, Icon]) => <button type="button" className={activeTab === label ? "active" : ""} aria-current={activeTab === label ? "page" : undefined} key={label} onClick={() => setActiveTab(label)}><Icon size={19} />{label}</button>)}</div>
      <div className="phone-home-indicator" />
      {demandMapOpen && <div className="demand-map-sheet" role="dialog" aria-modal="true" aria-labelledby="demand-map-title">
        <div className="demand-map-header"><div><span>RIDER NETWORK</span><h2 id="demand-map-title">Demand areas</h2><p>Active requests grouped by pickup area</p></div><button type="button" onClick={() => setDemandMapOpen(false)} aria-label="Close demand map"><X size={19} /></button></div>
        <div className="demand-map-canvas" aria-label="Schematic map of active delivery demand areas">
          <svg className="demand-map-roads" viewBox="0 0 360 260" preserveAspectRatio="none" aria-hidden="true">
            <path d="M-12 42 C56 82 92 14 158 58 S270 107 370 39" />
            <path d="M-15 177 C62 124 102 229 173 166 S284 119 372 207" />
            <path d="M51 -10 C90 52 38 119 98 270" />
            <path d="M220 -12 C169 48 260 107 212 267" />
            <path d="M319 -10 C260 63 344 115 292 272" />
          </svg>
          {demandAreas.map(area => <button
            type="button"
            key={area.name}
            className={`demand-map-marker demand-${area.level} ${selectedArea?.name === area.name ? "is-selected" : ""}`}
            style={{ left: `${area.left}%`, top: `${area.top}%` }}
            onClick={() => setSelectedDemandArea(area.name)}
            aria-label={`${area.name}: ${area.count} active ${area.count === 1 ? "request" : "requests"}, ${area.level} demand`}
            title={`${area.name}: ${area.count} active ${area.count === 1 ? "request" : "requests"}`}
          ><span>{area.count}</span></button>)}
          {!demandAreas.length && <div className="demand-map-empty">No active requests to map yet.</div>}
          <span className="demand-map-caption">SCHEMATIC · ACTIVE ORDER DATA</span>
        </div>
        <div className="demand-map-legend" aria-label="Demand level legend">
          <span><i className="demand-high" />High</span><span><i className="demand-medium" />Medium</span><span><i className="demand-low" />Low</span>
        </div>
        {selectedArea && <div className={`demand-selected-area demand-${selectedArea.level}`}>
          <span className="demand-selected-dot" /><div><b>{selectedArea.name}</b><small>{selectedArea.level} demand</small></div><strong>{selectedArea.count} {selectedArea.count === 1 ? "request" : "requests"}</strong>
        </div>}
        <div className="demand-area-list">
          {demandAreas.map(area => <button type="button" key={area.name} onClick={() => setSelectedDemandArea(area.name)}>
            <i className={`demand-${area.level}`} /><span><b>{area.name}</b><small>{area.level} demand</small></span><strong>{area.count}</strong>
          </button>)}
        </div>
        <p className="demand-map-footnote">High: 4+ active orders · Medium: 2–3 · Low: 1</p>
      </div>}
    </div>
    {toast && <div className="toast rider-toast"><CheckCircle2 size={17} />{toast}</div>}
  </div>;
}

export { CustomerExperience, RiderExperience };
