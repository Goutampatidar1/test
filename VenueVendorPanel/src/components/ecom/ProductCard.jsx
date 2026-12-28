import { Link } from "react-router-dom";
import { FiEye, FiEdit2, FiTrash2 } from "react-icons/fi";
import { AppImage } from "../AppImage.jsx";
import { formatInr } from "../../utils/venueListMapper.js";

function productStatus(product) {
  if (product.adminApproved === false) {
    return { label: "Pending approval", tone: "pending" };
  }
  if (product.status === "inactive") {
    return { label: "Inactive", tone: "cancelled" };
  }
  return { label: "Active", tone: "confirmed" };
}

export function ProductCard({ product, onDelete }) {
  const status = productStatus(product);
  const image = product.thumbnail || product.images?.[0] || "";
  const productUrl = `/vendor/products/${product._id || product.id}`;

  return (
    <article className="vendor-ecom-product-card">
      <Link to={productUrl} className="vendor-ecom-product-card__media" aria-label={`View ${product.name || "product"}`}>
        <AppImage src={image} alt="" className="vendor-ecom-product-card__img" />
      </Link>
      <div className="vendor-ecom-product-card__body">
        <div className="vendor-ecom-product-card__head">
          <h3 className="vendor-ecom-product-card__name"><Link to={productUrl}>{product.name || "Untitled product"}</Link></h3>
          <span className={`vendor-dash-badge vendor-dash-badge--${status.tone}`}>{status.label}</span>
        </div>
        {product.subCategory?.name || product.category?.name ? (
          <p className="vendor-ecom-product-card__meta">
            {[product.category?.name, product.subCategory?.name].filter(Boolean).join(" · ")}
          </p>
        ) : null}
        <p className="vendor-ecom-product-card__price">{formatInr(product.price ?? product.sellingPrice ?? 0)}</p>
        <div className="vendor-ecom-product-card__actions">
          <Link to={productUrl} className="vendor-action-icon" aria-label="View" title="View product"><FiEye aria-hidden="true" /></Link>
          <Link to={`${productUrl}/edit`} className="vendor-action-icon" aria-label="Edit" title="Edit product"><FiEdit2 aria-hidden="true" /></Link>
          <button type="button" className="vendor-action-icon vendor-action-icon--danger" aria-label="Delete" title="Delete product" onClick={() => onDelete(product)}>
            <FiTrash2 aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
