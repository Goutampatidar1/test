import { ArrowDown, ArrowUpRight, Search } from "lucide-react";
import "./CommerceIntro.css";
import { Cutout } from "../components/media/Photo";

type CommerceIntroProps = {
  productCount?: number;
  onBrowse: () => void;
  onSearch: (query: string) => void;
};

export function CommerceIntro({
  productCount,
  onBrowse,
  onSearch,
}: CommerceIntroProps) {
  return (
    <section className="commerceIntro" aria-labelledby="commerceIntroTitle">
      <div className="commerceIntroCopy">
        <span className="commerceIntroEyebrow">THE OHO EDIT</span>
        <h1 id="commerceIntroTitle">
          Everyday finds.
          <br />
          <em>A little extraordinary.</em>
        </h1>
        <p>
          Explore products from local sellers. Find your next favourite, from
          everyday essentials to something just for you.
        </p>
        <form
          className="commerceIntroSearch"
          role="search"
          aria-label="Find your next favourite"
          onSubmit={(event) => {
            event.preventDefault();
            const query = new FormData(event.currentTarget).get("query");
            onSearch(String(query || "").trim());
          }}
        >
          <Search size={19} aria-hidden="true" />
          <input
            name="query"
            aria-label="Find a product"
            placeholder="Search your next find"
            maxLength={150}
          />
          <button type="submit" aria-label="Find products">
            <ArrowUpRight size={20} />
          </button>
        </form>
        <button className="commerceIntroBrowse" onClick={onBrowse}>
          Explore the collection <ArrowDown size={17} aria-hidden="true" />
        </button>
      </div>
      <div className="commerceIntroArt" aria-hidden="true">
        <div className="commerceIntroArch" />
        <Cutout
          className="commerceIntroHeadphones"
          name="headphones"
          alt=""
          priority
          fetchPriority="high"
          sizes="(min-width: 761px) 40vw, 57vw"
        />
        <Cutout
          className="commerceIntroWatch"
          name="watch"
          alt=""
          fetchPriority="low"
          sizes="(min-width: 761px) 18vw, 27vw"
        />
        <span className="commerceIntroCaption">Discover your everyday</span>
      </div>
      {typeof productCount === "number" && productCount > 0 && (
        <span className="commerceIntroCount">
          {productCount.toLocaleString("en-IN")} products to explore
        </span>
      )}
    </section>
  );
}
