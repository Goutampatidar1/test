import { Link } from "react-router-dom";

// Vendor submission is intentionally closed until backend authorization is enabled.
export const allIndiaVendorAccessEnabled = false;

export function AllIndiaProductsPage() {
  return (
    <section className="page-card" aria-labelledby="all-india-title">
      <div className="page-card__head">
        <div>
          <h2 id="all-india-title" className="page-card__title">All India Products</h2>
          <p className="page-card__desc">This website catalogue is currently managed by the administrator.</p>
        </div>
        <Link className="btn btn--ghost" to="/vendor/products">My products</Link>
      </div>
    </section>
  );
}
