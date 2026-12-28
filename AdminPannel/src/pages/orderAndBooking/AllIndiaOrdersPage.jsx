import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useParams } from "react-router-dom";
import {
  adminGetAllIndiaOrder,
  adminListAllIndiaOrders,
  adminUpdateAllIndiaOrder,
} from "../../api/adminAllIndiaOrders.js";
import { AdminSearchField } from "../../components/AdminSearchField.jsx";
import { ListPagination } from "../../components/ListPagination.jsx";
import { logout } from "../../store/authSlice.js";

const STATUSES = [
  "placed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "awaiting_payment",
  "failed",
];
const TRANSITIONS = {
  placed: ["processing", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
};

function allowedStatuses(order) {
  if (Array.isArray(order.allowedStatuses)) return order.allowedStatuses;
  const transitions = TRANSITIONS[order.status] || [];
  if (order.isTestOrder || order.paymentMethod === "cod") return transitions;
  if (order.paymentMethod === "online" && order.paymentStatus === "paid") {
    return transitions.filter((status) => status !== "cancelled");
  }
  return [];
}
const amount = (value) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    Number(value) || 0,
  );
const label = (value) => String(value || "Unknown").replace(/_/g, " ");
const date = (value) => (value ? new Date(value).toLocaleString("en-IN") : "—");

export function AllIndiaOrdersPage() {
  const { orderId } = useParams();
  const token = useSelector((state) => state.auth.adminToken);
  const dispatch = useDispatch();
  const [rows, setRows] = useState([]);
  const [order, setOrder] = useState(null);
  const [pagination, setPagination] = useState({ pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState("");
  const [nextStatus, setNextStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setNotice("");
    const request = orderId
      ? adminGetAllIndiaOrder(token, orderId)
      : adminListAllIndiaOrders(token, {
          page,
          limit: 10,
          search: debouncedSearch,
          status,
        });
    request
      .then((result) => {
        if (!active) return;
        if (orderId) {
          setOrder(result);
          setNextStatus(result.status);
        } else {
          setRows(result.orders || []);
          setPagination(result.pagination || { pages: 1, total: 0 });
        }
      })
      .catch((failure) => {
        if (!active) return;
        if (failure.status === 401) dispatch(logout());
        setError(failure.message || "Could not load All India orders.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, dispatch, orderId, page, debouncedSearch, status]);

  async function saveStatus(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updated = await adminUpdateAllIndiaOrder(
        token,
        orderId,
        nextStatus,
      );
      setOrder(updated);
      setNextStatus(updated.status);
      setNotice("Order status updated.");
    } catch (failure) {
      if (failure.status === 401) dispatch(logout());
      setError(failure.message || "Could not update this order.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="user-page">
      <div className="page-card">
        <div className="page-card__head payment-head">
          <div>
            <h2 className="page-card__title">
              {orderId ? "All India order details" : "All India Orders"}
            </h2>
            <p className="text-muted small mb-0 mt-2">
              Website orders for the All India catalogue
            </p>
          </div>
          {orderId ? (
            <Link to="/admin/all-india-orders" className="btn btn--ghost">
              Back to orders
            </Link>
          ) : (
            <AdminSearchField
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search order, customer or phone"
              aria-label="Search All India orders"
            />
          )}
        </div>
        {error && (
          <div className="alert alert-danger mx-3" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="alert alert-success mx-3" role="status">
            {notice}
          </div>
        )}
        {loading ? (
          <p className="table-placeholder" role="status">
            Loading orders…
          </p>
        ) : orderId ? (
          order && (
            <OrderDetails
              order={order}
              nextStatus={nextStatus}
              setNextStatus={setNextStatus}
              saving={saving}
              onSave={saveStatus}
            />
          )
        ) : (
          <>
            <div className="user-list-filters">
              <label className="d-flex align-items-center gap-2">
                Status
                <select
                  className="user-list-status-select"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All statuses</option>
                  {STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {label(value)}
                    </option>
                  ))}
                </select>
              </label>
              <span className="text-muted small">
                {pagination.total} orders
              </span>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Customer</th>
                    <th>Items</th>
                    <th>Total</th>
                    <th>Payment</th>
                    <th>Status</th>
                    <th>Placed</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length ? (
                    rows.map((row) => (
                      <tr key={row._id}>
                        <td>
                          <span className="data-table__strong">
                            {row.orderNumber}
                          </span>
                          {row.isTestOrder && (
                            <span className="badge text-bg-warning d-block mt-1">
                              Test order
                            </span>
                          )}
                        </td>
                        <td>
                          {row.customer?.name ||
                            row.shippingAddress?.fullName ||
                            "Customer"}
                          <br />
                          <span className="text-muted small">
                            {row.customer?.phone || row.shippingAddress?.phone}
                          </span>
                        </td>
                        <td>
                          {row.items?.reduce(
                            (sum, item) => sum + item.quantity,
                            0,
                          ) || 0}
                        </td>
                        <td>{amount(row.summary?.grandTotal)}</td>
                        <td>
                          {label(row.paymentStatus)}
                          <br />
                          <span className="small text-muted">
                            {label(row.paymentMethod)}
                          </span>
                        </td>
                        <td className="text-capitalize">{label(row.status)}</td>
                        <td>{date(row.createdAt)}</td>
                        <td>
                          <Link
                            className="btn btn--ghost btn--sm"
                            to={`/admin/all-india-orders/${row._id}`}
                          >
                            View order
                          </Link>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8}>
                        <p className="table-placeholder">
                          No All India orders found.
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <ListPagination
              page={page}
              pages={pagination.pages}
              total={pagination.total}
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  );
}

function OrderDetails({ order, nextStatus, setNextStatus, saving, onSave }) {
  const address = order.shippingAddress || {};
  const transitions = allowedStatuses(order);
  return (
    <div className="p-3 p-lg-4">
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <h3 className="h5 mb-0">{order.orderNumber}</h3>
        {order.isTestOrder && (
          <span className="badge text-bg-warning">Test order</span>
        )}
        <span className="text-muted small">{date(order.createdAt)}</span>
      </div>
      {order.isTestOrder && (
        <div className="alert alert-warning">
          Test checkout completed without payment.
        </div>
      )}
      <div className="row g-4 mb-4">
        <section className="col-md-6">
          <h4 className="h6">Customer and delivery</h4>
          <p className="mb-1">{order.customer?.name || address.fullName}</p>
          <p className="mb-1">{order.customer?.phone || address.phone}</p>
          <p className="text-muted mb-0">
            {[
              address.houseNoBuilding,
              address.roadAreaColony,
              address.city,
              address.state,
              address.pincode,
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
        </section>
        <section className="col-md-6">
          <h4 className="h6">Payment and fulfilment</h4>
          <p className="mb-1 text-capitalize">
            {label(order.paymentMethod)} · {label(order.paymentStatus)}
          </p>
          {order.payment?.paymentId && (
            <p className="small text-break">
              Payment reference {order.payment.paymentId}
            </p>
          )}
          <form
            onSubmit={onSave}
            className="d-flex flex-wrap align-items-end gap-2 mt-3"
          >
            <label className="flex-grow-1">
              Order status
              <select
                className="form-select mt-1"
                value={nextStatus}
                onChange={(event) => setNextStatus(event.target.value)}
                disabled={saving || !transitions.length}
              >
                {[order.status, ...transitions].map((value) => (
                  <option value={value} key={value}>
                    {label(value)}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="btn btn--primary"
              disabled={saving || !transitions.includes(nextStatus)}
            >
              {saving ? "Saving…" : "Update status"}
            </button>
          </form>
        </section>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th>Quantity</th>
              <th>Unit price</th>
              <th>Total including tax</th>
            </tr>
          </thead>
          <tbody>
            {order.items?.map((item, index) => (
              <tr key={`${item.productId}-${index}`}>
                <td>
                  {item.productName}
                  {item.selectedAttributes?.length > 0 && (
                    <div className="small text-muted">
                      {item.selectedAttributes
                        .map(
                          (attribute) =>
                            `${attribute.title} ${attribute.value}`,
                        )
                        .join(" · ")}
                    </div>
                  )}
                </td>
                <td>{item.variantSku || "—"}</td>
                <td>{item.quantity}</td>
                <td>{amount(item.unitPrice)}</td>
                <td>
                  {amount(
                    item.quantity * (item.unitPrice + (item.taxValue || 0)),
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="row justify-content-end mt-4 mb-0">
        <dt className="col-6 col-lg-3">Subtotal</dt>
        <dd className="col-6 col-lg-2 text-end">
          {amount(order.summary?.subTotal)}
        </dd>
        <div className="w-100" />
        <dt className="col-6 col-lg-3">Tax</dt>
        <dd className="col-6 col-lg-2 text-end">
          {amount(order.summary?.taxTotal)}
        </dd>
        <div className="w-100" />
        <dt className="col-6 col-lg-3">Delivery</dt>
        <dd className="col-6 col-lg-2 text-end">
          {amount(order.summary?.shippingCharge)}
        </dd>
        <div className="w-100" />
        <dt className="col-6 col-lg-3">Order total</dt>
        <dd className="col-6 col-lg-2 text-end fw-bold">
          {amount(order.summary?.grandTotal)}
        </dd>
      </dl>
    </div>
  );
}
