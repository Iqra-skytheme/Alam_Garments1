import { useState, useEffect } from "react";
import { Toaster, toast } from "sonner";
import DashboardLayout from "./layouts/DashboardLayout";
import Dashboard from "./pages/Dashboard";
import Customers from "./pages/Customers";
import CustomerDetails from "./pages/CustomerDetails";
import Suppliers from "./pages/Suppliers";
import SupplierDetails from "./pages/SupplierDetails";
import Transactions from "./pages/Transactions";
import Reports from "./pages/Reports";
import Login from "./pages/Login";
import Settings from "./pages/Settings";
import PartyModal from "./components/SupplierModal";
import EntryModal from "./components/RecordPurchaseModal";
import Cards from "./pages/Cards";
import { getActiveSession, clearSession } from "./services/authService";
import { apiGet, apiPut } from "./services/api";
import "./book.css";
export default function App() {
  const activeSession = getActiveSession();
  const [isAuthenticated, setIsAuthenticated] = useState(!!activeSession);
  const [loading, setLoading] = useState(!!activeSession);
  const [currentPage, setCurrentPage] = useState(
    () =>
      localStorage.getItem("hisabkitab_currentPage") ||
      (activeSession ? "dashboard" : "login"),
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState(
    () => localStorage.getItem("hisabkitab_selectedCustomerId") || null,
  );
  const [selectedSupplierId, setSelectedSupplierId] = useState(
    () => localStorage.getItem("hisabkitab_selectedSupplierId") || null,
  );
  const [shopInfo, setShopInfo] = useState({
    name: "Alam Garments",
    owner: "Muhammad Ali",
    countryCode: "+92",
    phone: "",
    email: "",
    currency: "Rs.",
    category: "Garments & Clothing",
    creditLimit: 50000,
    whatsappReceipts: true,
    smsReminders: true,
    autoBackup: true,
  });
  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [supplierTransactions, setSupplierTransactions] = useState([]);
  const [bin, setBin] = useState([]),
    [duplicates, setDuplicates] = useState([]),
    [modal, show] = useState(null),
    [statementTarget, setTarget] = useState(null);
  const [activeTxnFilter, setActiveTxnFilter] = useState("all");
  const [activeCustFilter, setActiveCustFilter] = useState("all");

  function applyData(data) {
    setCustomers(
      (data.customers || []).map((c) => ({ ...c, id: c._id || c.id })),
    );
    setSuppliers((data.suppliers || []).map((p) => ({ ...p, id: p._id })));
    setTransactions(
      (data.transactions || []).map((t) => ({
        ...t,
        id: t._id || t.id,
        customerId: String(t.customerId),
      })),
    );
    setSupplierTransactions(
      (data.supplierTransactions || []).map((t) => ({
        ...t,
        id: t._id || t.id,
        supplierId: String(t.supplierId),
      })),
    );
    setBin(data.bin || []);
    setDuplicates(data.duplicates || []);
    if (data.shopInfo) setShopInfo(data.shopInfo);
    return data;
  }
  const refreshData = () =>
    apiGet("/bootstrap")
      .then(applyData)
      .catch((e) =>
        toast.error("Refresh failed. Reload the page.", {
          description: e.message,
        }),
      );
  useEffect(() => {
    let active = true;
    if (isAuthenticated)
      apiGet("/bootstrap")
        .then((data) => {
          if (active) applyData(data);
        })
        .catch((e) => {
          if (active) {
            toast.error(e.message);
            clearSession();
            setIsAuthenticated(false);
            setCurrentPage("login");
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const handleUpdateShopInfo = async (updatedInfo) => {
    try {
      const data = await apiPut("/settings", updatedInfo);
      setShopInfo(data);
      toast.success("Profile & Store Settings Saved!", {
        description: `${data.name} settings and profile updated successfully.`,
      });
    } catch (e) {
      toast.error("Could not save settings", { description: e.message });
    }
  };

  const handleNavigate = (page, targetOrFilter = null) => {
    setTarget(page === "reports" ? targetOrFilter : null);
    setCurrentPage(page);
    if (page === "transactions")
      setActiveTxnFilter(
        typeof targetOrFilter === "string"
          ? targetOrFilter
          : targetOrFilter?.typeFilter || "all",
      );
    if (page === "customers")
      setActiveCustFilter(
        typeof targetOrFilter === "string"
          ? targetOrFilter
          : targetOrFilter?.statusFilter || "all",
      );
    try {
      localStorage.setItem("hisabkitab_currentPage", page);
      if (page === "customer-details") {
        const id =
          typeof targetOrFilter === "string"
            ? targetOrFilter
            : targetOrFilter?.id;
        setSelectedCustomerId(id);
        if (id) localStorage.setItem("hisabkitab_selectedCustomerId", id);
      } else {
        setSelectedCustomerId(null);
        localStorage.removeItem("hisabkitab_selectedCustomerId");
      }
      if (page === "supplier-details") {
        const id =
          typeof targetOrFilter === "string"
            ? targetOrFilter
            : targetOrFilter?.id;
        setSelectedSupplierId(id);
        if (id) localStorage.setItem("hisabkitab_selectedSupplierId", id);
      } else {
        setSelectedSupplierId(null);
        localStorage.removeItem("hisabkitab_selectedSupplierId");
      }
    } catch {
      /* Storage may be unavailable. */
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleLogin = (loginData) => {
    setLoading(true);
    setIsAuthenticated(true);
    setCurrentPage("dashboard");
    localStorage.setItem("hisabkitab_currentPage", "dashboard");
    if (loginData?.shopInfo)
      setShopInfo((prev) => ({ ...prev, ...loginData.shopInfo }));
  };
  const handleLogout = () => {
    show(null);
    setBin([]);
    clearSession();
    setIsAuthenticated(false);
    setCustomers([]);
    setSuppliers([]);
    setTransactions([]);
    setSupplierTransactions([]);
    setCurrentPage("login");
    localStorage.removeItem("hisabkitab_currentPage");
    localStorage.removeItem("hisabkitab_selectedCustomerId");
    localStorage.removeItem("hisabkitab_selectedSupplierId");
  };

  if (!isAuthenticated || currentPage === "login") {
    return (
      <>
        <Toaster position="top-right" richColors closeButton />
        <Login onLogin={handleLogin} shopInfo={shopInfo} />
      </>
    );
  }

  // Titles for Header
  const pageTitles = {
    dashboard: {
      title: "Khata Dashboard",
    },
    customers: {
      title: "Customers Directory",
    },
    "customer-details": {
      title: "Customer Khata Ledger",
    },
    suppliers: {
      title: "Suppliers Directory",
    },
    "supplier-details": {
      title: "Supplier Details & Info",
    },
    transactions: {
      title: "Transaction Ledger",
    },
    reports: {
      title: "Financial Analytics & Reports",
    },
    cards: { title: "Digital Business Cards" },
    settings: {
      title: "Profile & Store Settings",
    },
  };

  const currentHeaderInfo = pageTitles[currentPage] || pageTitles.dashboard;
  if (loading) return <div className="ag-empty">Loading Alam Garments…</div>;
  const book = {
    customers,
    suppliers,
    transactions,
    supplierTransactions,
    shopInfo,
    bin,
    duplicates,
    show,
    refresh: refreshData,
    navigate: handleNavigate,
    go: (role, id) =>
      handleNavigate(
        role === "customers" ? "customer-details" : "supplier-details",
        id,
      ),
    report: (target) => handleNavigate("reports", target),
  };
  const handleOpenAddTransaction = (type, id) =>
    customers.some((p) => !p.archived)
      ? show({
          mode: "entry",
          type: type === "Jama" ? "Got" : "Gave",
          role: "customers",
          id,
        })
      : show({ mode: "party", role: "customers" });

  function quickEntry() {
    const supplier =
      currentPage === "suppliers" || currentPage === "supplier-details";
    const role = supplier ? "suppliers" : "customers";
    const id = supplier ? selectedSupplierId : selectedCustomerId;
    const target = book[role].find((p) => p._id === id);
    if (target?.archived)
      return toast.info("Restore the party before posting a new entry.");
    if (!book[role].some((p) => !p.archived))
      return show({ mode: "party", role });
    show({
      mode: "entry",
      role,
      id: target?._id,
      type: supplier ? "Got" : "Gave",
    });
  }
  const handleOpenAddCustomer = () =>
    show({ mode: "party", role: "customers" });
  return (
    <>
      <Toaster position="top-right" richColors closeButton />
      <DashboardLayout
        currentPage={currentPage}
        setCurrentPage={handleNavigate}
        shopInfo={shopInfo}
        onLogout={handleLogout}
        title={currentHeaderInfo.title}
        subtitle={currentHeaderInfo.subtitle}
        onQuickAddTransaction={quickEntry}
      >
        {currentPage === "dashboard" && (
          <Dashboard
            customers={customers}
            transactions={transactions}
            suppliers={suppliers}
            supplierTransactions={supplierTransactions}
            onNavigate={handleNavigate}
            onOpenAddTransaction={handleOpenAddTransaction}
            onOpenAddCustomer={handleOpenAddCustomer}
            onAddSupplier={() => show({ mode: "party", role: "suppliers" })}
            currency={shopInfo.currency}
          />
        )}

        {currentPage === "customers" && (
          <Customers book={book} initial={activeCustFilter} />
        )}
        {currentPage === "suppliers" && <Suppliers book={book} />}
        {currentPage === "customer-details" && (
          <CustomerDetails
            key={selectedCustomerId}
            book={book}
            id={selectedCustomerId}
          />
        )}
        {currentPage === "supplier-details" && (
          <SupplierDetails
            key={selectedSupplierId}
            book={book}
            id={selectedSupplierId}
          />
        )}
        {currentPage === "transactions" && (
          <Transactions book={book} initial={activeTxnFilter} />
        )}
        {currentPage === "reports" && (
          <Reports book={book} initial={statementTarget} />
        )}
        {currentPage === "cards" && <Cards shop={shopInfo} />}
        {currentPage === "settings" && (
          <Settings
            shopInfo={shopInfo}
            onUpdateShopInfo={handleUpdateShopInfo}
          />
        )}
      </DashboardLayout>

      {modal &&
        (modal.mode === "party" ? (
          <PartyModal book={book} {...modal} close={() => show(null)} />
        ) : (
          <EntryModal book={book} {...modal} close={() => show(null)} />
        ))}
    </>
  );
}
