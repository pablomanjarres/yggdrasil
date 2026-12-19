import claude from './products/claude.svg';
import jira from './products/jira.svg';
import linkedin from './products/linkedin.svg';
import pangram from './products/pangram.svg';
import rovo from './products/rovo.svg';

const marks = { claude, jira, linkedin, pangram, rovo };

export function ProductMark({ product }: { product: keyof typeof marks }) {
  return <img className="product-mark" alt="" aria-hidden="true" draggable={false}
    data-product={product} src={marks[product].src}/>;
}
