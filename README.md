# Social Media Time Tracker

A powerful Chrome extension for tracking and managing your social media usage with enterprise-grade features.

## Features

### Core Features
- **Real-time Tracking**: Monitor time spent on Facebook, Twitter, Instagram, LinkedIn, YouTube, TikTok, Reddit, and Pinterest
- **Usage Limits**: Set daily time limits for each platform
- **Smart Notifications**: Get alerted at 50%, 75%, and 100% of your daily limit
- **Badge Indicator**: See current usage time directly in your browser toolbar
- **Idle Detection**: Automatically pauses tracking when you're away
- **Usage History**: 30-day historical data with automatic archiving

### Premium Features
- **Focus Mode**: Block access to platforms after limits are exceeded with grace period option
- **Analytics Dashboard**: Visualize your usage patterns with interactive charts
- **Dark Mode**: Easy on the eyes with system-aware theme switching
- **Break Reminders**: Get notified after extended usage sessions
- **Data Export**: Export your data in JSON or CSV format
- **Keyboard Shortcuts**: Quick access to popup and options
- **Custom Categories**: Group platforms and set category-based limits

### Enterprise Features
- **Managed Policies**: IT admin support via Chrome's managed storage
- **Accessibility**: Full ARIA support and screen reader compatibility
- **Scheduled Tracking**: Only track during specific hours
- **Privacy First**: All data stored locally, nothing sent to external servers

## Installation

### From Chrome Web Store
[Link will be added after publication]

### Manual Installation (Developer Mode)
1. Download or clone this repository
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable "Developer mode" (toggle in top right)
4. Click "Load unpacked"
5. Select the extension directory

## Usage

1. **Set Limits**: Click the extension icon and configure time limits for each platform
2. **Monitor Usage**: The badge shows your current usage time
3. **Review Analytics**: Open the analytics dashboard to see detailed insights
4. **Enable Focus Mode**: Turn on focus mode to block distracting sites after limits

## Privacy Policy

View our [Privacy Policy](https://jahirbasha-n.github.io/social-media-tracker/privacy-policy.html)

## Development

### Prerequisites
- Node.js (for icon generation)
- Chrome browser

### Building Icons
```bash
npm install
node generate-icons.js
```

### Project Structure
```
social-media-tracker/
├── manifest.json           # Extension configuration
├── background/
│   └── service-worker.js  # Background tracking logic
├── content/
│   ├── content.js         # In-page notifications
│   └── focus-mode.js      # Block screen implementation
├── popup/                 # Extension popup UI
├── options/               # Settings page
├── analytics/             # Analytics dashboard
├── shared/                # Shared utilities
│   ├── constants.js
│   ├── storage-queue.js
│   ├── validators.js
│   ├── theme.js
│   └── accessibility.js
└── icons/                 # Extension icons
```

## Technologies

- Chrome Extension Manifest V3
- Vanilla JavaScript (no frameworks)
- Canvas API for charts (no external dependencies)
- CSS Custom Properties for theming

## Security

- Content Security Policy (CSP) enforced
- XSS prevention via DOM APIs (no innerHTML)
- Input validation and sanitization
- Race condition prevention with storage queue
- HTTPS-only content scripts

## Contributing

Issues and pull requests are welcome!

## License

MIT License - feel free to use this extension for personal or commercial purposes.

## Support

For questions or issues, please open an issue on GitHub.

---

**Built with ❤️ for better productivity**
