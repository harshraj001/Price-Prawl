/** Quiet shapes where the shops and the windows will be, while a product is being checked. */
export const Outline = () => (
  <section className="s first loading outline" aria-hidden="true">
    <div className="wrap two">
      <div>
        <i className="head" />
        {Array.from({ length: 4 }, (_, i) => (
          <i className="row" key={i} />
        ))}
      </div>
      <div>
        <i className="head" />
        <i className="block" />
      </div>
    </div>
  </section>
);
