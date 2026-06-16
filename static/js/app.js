// State Management
let state = {
    allNotes: [],        // Original notes array from API
    filteredNotes: [],   // Notes after applying search and filters
    activeType: 'all',   // Active type filter pill ('all', 'Feature', etc.)
    searchQuery: '',     // Current search text
    collapsedDates: new Set() // Set of date strings that are collapsed
};

// DOM Elements
const elements = {
    refreshBtn: document.getElementById('refresh-btn'),
    lastFetchedText: document.getElementById('last-fetched'),
    statusText: document.getElementById('status-text'),
    statusDot: document.querySelector('.status-dot'),
    searchInput: document.getElementById('search-input'),
    clearSearchBtn: document.getElementById('clear-search-btn'),
    typeFilters: document.getElementById('type-filters'),
    resultsCount: document.getElementById('results-count'),
    expandAllBtn: document.getElementById('expand-all-btn'),
    collapseAllBtn: document.getElementById('collapse-all-btn'),
    notesFeed: document.getElementById('notes-feed'),
    loadingState: document.getElementById('loading-state'),
    errorState: document.getElementById('error-state'),
    errorMessage: document.getElementById('error-message'),
    retryBtn: document.getElementById('retry-btn'),
    emptyState: document.getElementById('empty-state'),
    resetFiltersBtn: document.getElementById('reset-filters-btn')
};

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    fetchReleaseNotes();
    setupEventListeners();
});

// Setup Event Listeners
function setupEventListeners() {
    // Refresh button
    elements.refreshBtn.addEventListener('click', () => fetchReleaseNotes(true));
    elements.retryBtn.addEventListener('click', () => fetchReleaseNotes(true));
    
    // Search input
    elements.searchInput.addEventListener('input', handleSearchInput);
    elements.clearSearchBtn.addEventListener('click', clearSearch);
    
    // Type filters
    elements.typeFilters.addEventListener('click', handleTypeFilterClick);
    
    // Expand/Collapse All
    elements.expandAllBtn.addEventListener('click', expandAll);
    elements.collapseAllBtn.addEventListener('click', collapseAll);
    
    // Empty state reset button
    elements.resetFiltersBtn.addEventListener('click', resetAllFilters);
}

// Fetch Release Notes from API
async function fetchReleaseNotes(forceRefresh = false) {
    showLoading();
    setSyncStatus('syncing', 'Syncing...');
    
    try {
        const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.status === 'success') {
            state.allNotes = data.notes;
            
            // Assign original index to all items for accurate lookup when tweeting
            state.allNotes.forEach(entry => {
                entry.items.forEach((item, idx) => {
                    item.originalIndex = idx;
                });
            });
            
            // Format & display last fetched time
            const lastFetchedDate = new Date(data.last_fetched);
            elements.lastFetchedText.textContent = formatFetchedTime(lastFetchedDate);
            
            // Update connection status
            setSyncStatus('connected', 'Connected');
            
            // Reset collapse state on fresh load, keeping it expanded by default
            state.collapsedDates.clear();
            
            // Compute counts and render UI
            updateFilterCounts();
            applyFiltersAndRender();
        } else {
            throw new Error(data.message || 'Unknown server error');
        }
    } catch (error) {
        console.error('Error fetching release notes:', error);
        showError(error.message);
        setSyncStatus('error', 'Sync Failed');
    }
}

// Show Loading State
function showLoading() {
    elements.loadingState.classList.remove('hidden');
    elements.notesFeed.classList.add('hidden');
    elements.errorState.classList.add('hidden');
    elements.emptyState.classList.add('hidden');
    
    // Add spinning animation to refresh button
    const spinner = elements.refreshBtn.querySelector('.spinner-icon');
    if (spinner) spinner.classList.add('spinner-active');
    elements.refreshBtn.disabled = true;
}

// Show Error State
function showError(message) {
    elements.loadingState.classList.add('hidden');
    elements.notesFeed.classList.add('hidden');
    elements.emptyState.classList.add('hidden');
    elements.errorState.classList.remove('hidden');
    elements.errorMessage.textContent = message;
    
    stopRefreshSpinner();
}

// Stop Refresh Button Spinner
function stopRefreshSpinner() {
    const spinner = elements.refreshBtn.querySelector('.spinner-icon');
    if (spinner) spinner.classList.remove('spinner-active');
    elements.refreshBtn.disabled = false;
}

// Update Sync Connection Status
function setSyncStatus(status, text) {
    elements.statusText.textContent = text;
    elements.statusDot.className = 'status-dot';
    
    if (status === 'connected') {
        elements.statusDot.classList.add('green');
    } else if (status === 'syncing') {
        elements.statusDot.classList.add('yellow');
    } else {
        elements.statusDot.classList.add('red');
    }
}

// Format fetched timestamp into readable string
function formatFetchedTime(date) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + 
           ' (' + date.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ')';
}

// Compute counts of types based on ALL notes currently in state
function updateFilterCounts() {
    const counts = {
        all: 0,
        Feature: 0,
        Change: 0,
        Announcement: 0,
        Issue: 0,
        Breaking: 0
    };
    
    state.allNotes.forEach(entry => {
        entry.items.forEach(item => {
            counts.all++;
            const type = item.type;
            if (counts.hasOwnProperty(type)) {
                counts[type]++;
            } else {
                // If type is not one of the standard ones, treat it as general or change
                counts.Change++;
            }
        });
    });
    
    // Update badge elements
    document.getElementById('count-all').textContent = counts.all;
    document.getElementById('count-feature').textContent = counts.Feature;
    document.getElementById('count-change').textContent = counts.Change;
    document.getElementById('count-announcement').textContent = counts.Announcement;
    document.getElementById('count-issue').textContent = counts.Issue;
    document.getElementById('count-breaking').textContent = counts.Breaking;
}

// Handle Search Input Change
function handleSearchInput(e) {
    state.searchQuery = e.target.value.trim().toLowerCase();
    
    // Show/hide clear search button
    if (state.searchQuery) {
        elements.clearSearchBtn.style.display = 'block';
    } else {
        elements.clearSearchBtn.style.display = 'none';
    }
    
    applyFiltersAndRender();
}

// Clear Search Query
function clearSearch() {
    elements.searchInput.value = '';
    state.searchQuery = '';
    elements.clearSearchBtn.style.display = 'none';
    applyFiltersAndRender();
}

// Handle Type Filter Click
function handleTypeFilterClick(e) {
    const filterBtn = e.target.closest('.filter-pill');
    if (!filterBtn) return;
    
    // Remove active class from all pills and add to clicked pill
    document.querySelectorAll('.filter-pill').forEach(pill => pill.classList.remove('active'));
    filterBtn.classList.add('active');
    
    state.activeType = filterBtn.dataset.type;
    applyFiltersAndRender();
}

// Reset All Filters
function resetAllFilters() {
    clearSearch();
    document.querySelectorAll('.filter-pill').forEach(pill => pill.classList.remove('active'));
    document.querySelector('.filter-pill[data-type="all"]').classList.add('active');
    state.activeType = 'all';
    applyFiltersAndRender();
}

// Expand all cards
function expandAll() {
    state.collapsedDates.clear();
    document.querySelectorAll('.day-card').forEach(card => card.classList.remove('collapsed'));
}

// Collapse all cards
function collapseAll() {
    document.querySelectorAll('.day-card').forEach(card => {
        const date = card.dataset.date;
        state.collapsedDates.add(date);
        card.classList.add('collapsed');
    });
}

// Main Filter & Render Loop
function applyFiltersAndRender() {
    let totalItemsMatched = 0;
    let totalDaysMatched = 0;
    
    // Filter the notes
    state.filteredNotes = state.allNotes.map(entry => {
        // Deep copy items to avoid mutating original list
        const matchedItems = entry.items.filter(item => {
            // Type Match
            const matchesType = (state.activeType === 'all' || item.type === state.activeType);
            
            // Search Match
            let matchesSearch = true;
            if (state.searchQuery) {
                const searchInContent = item.content.toLowerCase().includes(state.searchQuery);
                const searchInType = item.type.toLowerCase().includes(state.searchQuery);
                const searchInDate = entry.date.toLowerCase().includes(state.searchQuery);
                matchesSearch = searchInContent || searchInType || searchInDate;
            }
            
            return matchesType && matchesSearch;
        });
        
        return {
            ...entry,
            items: matchedItems
        };
    }).filter(entry => entry.items.length > 0); // Only keep days that have matching items
    
    // Calculate counts
    state.filteredNotes.forEach(entry => {
        totalItemsMatched += entry.items.length;
        totalDaysMatched++;
    });
    
    // Update Results Count Label
    updateResultsCountLabel(totalItemsMatched, totalDaysMatched);
    
    // Render the Feed
    renderFeed();
}

// Update results label
function updateResultsCountLabel(itemsCount, daysCount) {
    if (state.activeType === 'all' && !state.searchQuery) {
        elements.resultsCount.textContent = `Showing all ${itemsCount} updates across ${daysCount} days`;
        return;
    }
    
    let filterDescription = '';
    if (state.activeType !== 'all') {
        filterDescription += ` [Type: ${state.activeType}s]`;
    }
    if (state.searchQuery) {
        filterDescription += ` [Search: "${state.searchQuery}"]`;
    }
    
    elements.resultsCount.textContent = `Found ${itemsCount} match${itemsCount === 1 ? '' : 'es'} across ${daysCount} day${daysCount === 1 ? '' : 's'}${filterDescription}`;
}

// Render the feed HTML
function renderFeed() {
    stopRefreshSpinner();
    
    if (state.filteredNotes.length === 0) {
        elements.notesFeed.classList.add('hidden');
        elements.emptyState.classList.remove('hidden');
        return;
    }
    
    elements.emptyState.classList.add('hidden');
    elements.loadingState.classList.add('hidden');
    elements.notesFeed.classList.remove('hidden');
    
    elements.notesFeed.innerHTML = '';
    
    state.filteredNotes.forEach((entry, index) => {
        const isCollapsed = state.collapsedDates.has(entry.date);
        
        // Count the summary of item types in this day for cards
        const typeSummaries = {};
        entry.items.forEach(item => {
            typeSummaries[item.type] = (typeSummaries[item.type] || 0) + 1;
        });
        
        // Build badges html
        const badgesHtml = Object.keys(typeSummaries).map(type => {
            const count = typeSummaries[type];
            return `<span class="summary-badge ${type.toLowerCase()}">${count} ${type}${count > 1 ? 's' : ''}</span>`;
        }).join(' ');
        
        // Parse date for relative string (optional, just calculate simple days ago)
        const relativeDateText = calculateRelativeDate(entry.updated);
        
        // Render Entry HTML
        const entryHtml = `
            <article class="day-entry" style="animation-delay: ${index * 0.05}s">
                <div class="day-date-sidebar">
                    <div class="day-date-sticky">
                        <div class="release-date">${entry.date}</div>
                        <div class="release-relative-date">${relativeDateText}</div>
                    </div>
                </div>
                
                <div class="day-card ${isCollapsed ? 'collapsed' : ''}" data-date="${entry.date}">
                    <div class="day-card-header" onclick="toggleCardCollapse('${entry.date}')">
                        <div class="card-title-summary">
                            ${badgesHtml}
                        </div>
                        <div class="card-actions-right">
                            ${entry.link ? `
                                <a href="${entry.link}" target="_blank" rel="noopener noreferrer" class="official-link" onclick="event.stopPropagation();" title="Open official GCP Release Page">
                                    <svg class="icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                        <path d="M10 6H6C4.89543 6 4 6.89543 4 8V18C4 19.1046 4.89543 20 6 20H16C17.1046 20 18 19.1046 18 18V14M14 4H20M20 4V10M20 4L12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                                    </svg>
                                </a>
                            ` : ''}
                            <svg class="chevron-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <path d="M6 9L12 15L18 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                            </svg>
                        </div>
                    </div>
                    
                    <div class="day-card-body">
                        <div class="items-list">
                            ${entry.items.map(item => `
                                <div class="release-note-item item-${item.type.toLowerCase()}">
                                    <div class="item-meta">
                                        <span class="type-pill">${item.type}</span>
                                        <button class="tweet-item-btn" onclick="tweetReleaseNote(this)" data-date="${entry.date}" data-index="${item.originalIndex}" title="Tweet about this update">
                                            <svg class="tweet-icon" viewBox="0 0 24 24" fill="currentColor">
                                                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                                            </svg>
                                            <span>Tweet</span>
                                        </button>
                                    </div>
                                    <div class="release-note-content">
                                        ${highlightSearchKeyword(item.content, state.searchQuery)}
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>
            </article>
        `;
        
        elements.notesFeed.insertAdjacentHTML('beforeend', entryHtml);
    });
}

// Toggle collapse on specific card
window.toggleCardCollapse = function(date) {
    const card = document.querySelector(`.day-card[data-date="${date}"]`);
    if (!card) return;
    
    if (state.collapsedDates.has(date)) {
        state.collapsedDates.delete(date);
        card.classList.remove('collapsed');
    } else {
        state.collapsedDates.add(date);
        card.classList.add('collapsed');
    }
};

// Simple relative date calculation
function calculateRelativeDate(dateString) {
    try {
        const date = new Date(dateString);
        const now = new Date();
        
        // Reset times to compare dates
        const d1 = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        const d2 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        
        const diffTime = Math.abs(d2 - d1);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        
        if (diffDays === 0) return 'Today';
        if (diffDays === 1) return 'Yesterday';
        if (diffDays < 7) return `${diffDays} days ago`;
        if (diffDays < 30) {
            const weeks = Math.floor(diffDays / 7);
            return `${weeks} week${weeks > 1 ? 's' : ''} ago`;
        }
        
        const months = Math.floor(diffDays / 30);
        return `${months} month${months > 1 ? 's' : ''} ago`;
    } catch (e) {
        return '';
    }
}

// Highlight search keywords in html
function highlightSearchKeyword(html, keyword) {
    if (!keyword) return html;
    
    // We want to avoid highlighting inside HTML tags (<...>)
    // A safe regex-based replace: split by HTML tags, highlight text parts, and rejoin.
    const parts = html.split(/(<[^>]+>)/g);
    const highlightedParts = parts.map(part => {
        if (part.startsWith('<') && part.endsWith('>')) {
            return part; // Return HTML tag untouched
        }
        
        // Escape keyword for regex safety
        const escapedKeyword = keyword.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
        const regex = new RegExp(`(${escapedKeyword})`, 'gi');
        return part.replace(regex, '<mark class="highlight">$1</mark>');
    });
    
    return highlightedParts.join('');
}

// Tweet a release note item
window.tweetReleaseNote = function(button) {
    const date = button.dataset.date;
    const itemIndex = parseInt(button.dataset.index, 10);
    
    // Find the item in our master notes list
    const entry = state.allNotes.find(e => e.date === date);
    if (!entry) return;
    const item = entry.items[itemIndex];
    if (!item) return;
    
    // 1. Convert HTML content to plain text
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = item.content;
    let cleanText = tempDiv.textContent || tempDiv.innerText || '';
    
    // Clean whitespace and newlines
    cleanText = cleanText.replace(/\s+/g, ' ').trim();
    
    // 2. Format Tweet
    // Twitter has a 280 character limit. Links are always counted as 23 characters.
    const prefix = `BigQuery ${item.type} (${date}): `;
    const hashtags = " #GoogleCloud #BigQuery";
    const link = entry.link ? ` ${entry.link}` : '';
    
    const linkLength = entry.link ? 23 + 1 : 0; // +1 for the prepended space
    const hashtagsLength = hashtags.length;
    const prefixLength = prefix.length;
    
    // Max characters available for the clean description text
    const maxTextLength = 280 - prefixLength - linkLength - hashtagsLength - 3; // -3 for ellipsis
    
    let tweetText = cleanText;
    if (tweetText.length > maxTextLength) {
        tweetText = tweetText.substring(0, maxTextLength).trim() + '...';
    }
    
    const fullTweet = `${prefix}${tweetText}${link}${hashtags}`;
    
    // 3. Open Twitter Web Intent in a new tab
    const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(fullTweet)}`;
    window.open(tweetUrl, '_blank', 'noopener,noreferrer');
};

