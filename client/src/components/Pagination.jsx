import { ChevronLeft, ChevronRight } from 'lucide-react';

function Pagination({ meta, onChange }) {
  if (!meta || meta.pages <= 1) return null;
  return (
    <nav className="pagination" aria-label="Pagination">
      <button
        type="button"
        className="btn btn-small"
        disabled={meta.page <= 1}
        onClick={() => onChange(meta.page - 1)}
      >
        <ChevronLeft size={16} /> Previous
      </button>
      <span>
        Page {meta.page} of {meta.pages}
      </span>
      <button
        type="button"
        className="btn btn-small"
        disabled={meta.page >= meta.pages}
        onClick={() => onChange(meta.page + 1)}
      >
        Next <ChevronRight size={16} />
      </button>
    </nav>
  );
}

export default Pagination;
