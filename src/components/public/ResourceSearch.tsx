"use client";
import { useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';

export default function ResourceSearch({index, children}: {index:string[]; children:ReactNode[]}) {
    const [query,setQuery] = useState('');
    const term = query.trim().toLowerCase();
    const results = children.filter((_,i) => index[i].toLowerCase().includes(term));
    return <>
        <div className="resource-search">
            <label className="resource-search-label">
                <span className="resource-search-icon"><Search size={16} aria-hidden="true" /></span>
                <input type="search" className="resource-search-input" aria-label="Search this category" placeholder="Search titles and descriptions" value={query} onChange={e=>setQuery(e.currentTarget.value)} />
            </label>
            <p className="resource-search-count" role="status">{results.length ? `${results.length} ${results.length===1?'resource':'resources'}` : 'Nothing matches your search.'}</p>
        </div>
        <div className="resource-grid">{results}</div>
    </>;
}
