import { Package } from "lucide-react";
import { photo } from "./api";

export default function OrderImage({ src }: { src?: string }) {
  return <div className="orderCard__image" aria-hidden="true">
    <Package size={28} />
    {src ? <img src={photo(src)} alt="" width="76" height="76" onError={(event) => { event.currentTarget.hidden = true; }} /> : null}
  </div>;
}
