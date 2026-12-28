import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Swal from "sweetalert2";
import { FiEdit2 } from "react-icons/fi";
import { vendorEcomGetProduct } from "../../api/vendorEcom.js";
import { AppImage } from "../../components/AppImage.jsx";
import { ProductForm } from "../../components/ecom/ProductForm.jsx";
import { formatInr } from "../../utils/venueListMapper.js";

export function ProductPage({ editing = false }) {
  const { productId } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState({ product: null, error: "", loading: true });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setState({ product: null, error: "", loading: true });
    vendorEcomGetProduct(productId).then((product) => {
      if (!cancelled) setState({ product, error: product ? "" : "Product not found.", loading: false });
    }).catch((error) => {
      if (!cancelled) setState({ product: null, error: error.message || "Could not load product.", loading: false });
    });
    return () => { cancelled = true; };
  }, [productId, retry, editing]);

  const { product, error, loading } = state;
  const productUrl = `/vendor/products/${productId}`;
  const images = product ? [...new Set([product.thumbnail, ...(product.images || [])].filter(Boolean))] : [];

  return (
    <div className="user-page vendor-editor-page vendor-venues-add-page vendor-product-page">
      <header className="user-page__toolbar d-flex flex-wrap align-items-center gap-3">
        <Link to={editing ? productUrl : "/vendor/products"} className="btn btn-light border">
          {editing ? "Back to product" : "Back to products"}
        </Link>
        <div className="flex-grow-1">
          <p className="vendor-editor-page__eyebrow text-secondary small text-uppercase mb-1">
            {editing ? "Edit product" : "Product details"}
          </p>
          <h1 className="user-page__title h4 mb-0">{product?.name || "Product"}</h1>
        </div>
        {product && !editing ? <Link to={`${productUrl}/edit`} className="vendor-venues-add-btn"><FiEdit2 aria-hidden="true" /> Edit Product</Link> : null}
      </header>

      {loading ? <p role="status" className="vendor-venues-empty">Loading product…</p> : null}
      {error ? <div role="alert" className="vendor-venues-empty vendor-venues-empty--error">
        <p>{error}</p><button type="button" className="btn btn-light border" onClick={() => setRetry((value) => value + 1)}>Retry</button>
      </div> : null}
      {product ? (
        <div className="user-page__card vendor-editor-page__card card shadow-sm border-0">
          <div className="card-body p-3 p-md-4">
            {editing ? (
              <ProductForm key={productId} initialProduct={product}
                onCancel={() => navigate(productUrl)}
                onSuccess={async () => {
                  await Swal.fire({ icon: "success", title: "Product updated", text: "Your changes were saved.", confirmButtonColor: "#141414" });
                  navigate(productUrl, { replace: true });
                }} />
            ) : (
              <div className="vendor-product-detail">
                <div className="vendor-product-detail__gallery">
                  {images.map((src, index) => <AppImage key={src} src={src} alt={`${product.name} — photo ${index + 1}`} className="vendor-product-detail__image" />)}
                </div>
                <div>
                  <p className="h3 mb-3">{formatInr(product.price ?? 0)}</p>
                  <dl className="vendor-product-detail__facts">
                    <dt>Status</dt><dd>{product.status === "active" ? "Active" : "Inactive"}</dd>
                    <dt>Approval</dt><dd>{product.adminApproved ? "Approved" : "Pending approval"}</dd>
                    <dt>SKU</dt><dd>{product.sku || "—"}</dd>
                    <dt>Category</dt><dd>{product.category?.name || "—"}</dd>
                    <dt>Sub-category</dt><dd>{product.subCategory?.name || "—"}</dd>
                    <dt>Stock</dt><dd>{product.stock ?? 0}</dd>
                    <dt>Minimum quantity</dt><dd>{product.moq ?? 1}</dd>
                    <dt>Variant type</dt><dd>{product.variantType === "multi" ? "Multiple variants" : "Single variant"}</dd>
                  </dl>
                  <h2 className="h5">Description</h2>
                  <p className="vendor-product-detail__description">{product.description || product.shortDescription || "No description added."}</p>
                  {product.combinations?.length ? <>
                    <h2 className="h5">Variants</h2>
                    <div className="table-responsive"><table className="table">
                      <thead><tr><th scope="col">SKU</th><th scope="col">Price</th><th scope="col">Stock</th></tr></thead>
                      <tbody>{product.combinations.map((variant) => <tr key={variant.sku}>
                        <td>{variant.sku}</td><td>{formatInr(variant.price)}</td><td>{variant.stock ?? 0}</td>
                      </tr>)}</tbody>
                    </table></div>
                  </> : null}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
