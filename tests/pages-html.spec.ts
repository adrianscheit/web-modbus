import {readFileSync} from "node:fs";
import {join} from "node:path";

const html = readFileSync(join(process.cwd(), "pages", "index.html"), "utf8");

describe('pages/index.html', () => {
    test('leaves watch data format options to be generated from source', () => {
        const select = html.match(/<select name="format"[^>]*>([\s\S]*?)<\/select>/);
        expect(select).not.toBeNull();
        expect(select![1].trim()).toBe('');
    });

    test('leaves decode format checkboxes to be generated from source', () => {
        const container = html.match(/<div[^>]*id="decodeFormatOptions"[^>]*>([\s\S]*?)<\/div>/);
        expect(container).not.toBeNull();
        expect(container![1].trim()).toBe('');
    });

    test('shows a noscript notice that JavaScript is required', () => {
        expect(html).toMatch(/<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
    });

    test('loads the generated bundle with a cache-busting query', () => {
        expect(html).toMatch(/<script src="main\.js\?v=\d+"><\/script>/);
    });

    test('shows the settings import button only when disconnected and export only when connected', () => {
        expect(html).toMatch(/<button[^>]*id="importSettingsButton"[^>]*>📂 Import settings<\/button>/);
        expect(html).toMatch(/<button[^>]*id="exportSettingsButton"[^>]*hidden[^>]*>💾 Export settings<\/button>/);
        expect(html).toMatch(/<input[^>]*type="file"[^>]*id="settingsFileInput"[^>]*hidden/);
    });
});
