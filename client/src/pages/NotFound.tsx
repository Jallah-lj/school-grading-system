import { Link } from 'react-router-dom';

import { EmptyState } from '../components/ui';

export default function NotFound() {
  return (
    <div className="card">
      <EmptyState
        title="Page not found"
        hint="The link may be old, or the page may have moved."
        icon="search"
        action={
          <Link to="/" className="btn-primary">
            Go to dashboard
          </Link>
        }
      />
    </div>
  );
}
