import os
import re
import datetime
import xml.etree.ElementTree as ET
import requests
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache
cache = {
    "data": None,
    "last_fetched": None
}
CACHE_DURATION = datetime.timedelta(minutes=10)

def parse_release_notes(xml_data):
    """
    Parses Google Cloud BigQuery release notes Atom XML feed.
    Splits each entry's HTML content by <h3> headers into individual release note items.
    """
    root = ET.fromstring(xml_data)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    parsed_entries = []
    
    for entry in root.findall('atom:entry', ns):
        title = entry.find('atom:title', ns).text
        updated = entry.find('atom:updated', ns).text
        link_elem = entry.find('atom:link', ns)
        link = link_elem.attrib.get('href') if link_elem is not None else ""
        content_elem = entry.find('atom:content', ns)
        content_html = content_elem.text if content_elem is not None else ""
        
        # Split content by <h3> headings
        items = []
        parts = re.split(r'<h3>(.*?)</h3>', content_html)
        if len(parts) > 1:
            # First element is text before the first <h3> (usually empty or whitespace)
            for i in range(1, len(parts), 2):
                h3_type = parts[i].strip()
                h3_content = parts[i+1].strip() if i+1 < len(parts) else ""
                
                # Clean up any leading/trailing whitespace or empty paragraphs
                h3_content = h3_content.strip()
                
                items.append({
                    "type": h3_type,
                    "content": h3_content
                })
        else:
            # Fallback if no <h3> headings are found
            items.append({
                "type": "General",
                "content": content_html.strip()
            })
            
        parsed_entries.append({
            "date": title,
            "updated": updated,
            "link": link,
            "items": items
        })
        
    return parsed_entries

def fetch_feed(bypass_cache=False):
    """
    Fetches the BigQuery release notes feed from RSS feed.
    Uses in-memory caching.
    """
    now = datetime.datetime.now()
    
    if (not bypass_cache and 
        cache["data"] is not None and 
        cache["last_fetched"] is not None and 
        (now - cache["last_fetched"]) < CACHE_DURATION):
        return cache["data"], cache["last_fetched"], "cache"
        
    # Cache miss or bypass_cache
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        xml_data = response.text
        
        parsed_data = parse_release_notes(xml_data)
        
        # Update cache
        cache["data"] = parsed_data
        cache["last_fetched"] = now
        
        return parsed_data, now, "live"
    except Exception as e:
        # If live fetch fails, fall back to cache if available
        if cache["data"] is not None:
            return cache["data"], cache["last_fetched"], "fallback"
        raise e

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    
    try:
        data, last_fetched, source = fetch_feed(bypass_cache=force_refresh)
        return jsonify({
            "status": "success",
            "source": source,
            "last_fetched": last_fetched.isoformat(),
            "notes": data
        })
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": f"Failed to fetch or parse release notes: {str(e)}"
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
