import {readFileSync} from "node:fs";
import {join} from "node:path";
import {WATCH_FORMATS} from "../src/address-watch";

const html = readFileSync(join(process.cwd(), "pages", "index.html"), "utf8");

describe('pages/index.html', () => {
    test('data format select lists all supported watch formats by default', () => {
        const select = html.match(/<select name="format"[^>]*>([\s\S]*?)<\/select>/);
        expect(select).not.toBeNull();

        const values = [...select![1].matchAll(/<option value="([^"]+)"/g)].map((it) => it[1]);
        expect(values).toEqual([...WATCH_FORMATS]);
        expect(html).toContain('<option value="Uint16" selected>Uint16</option>');
    });

    test('loads the generated bundle with a cache-busting query', () => {
        expect(html).toMatch(/<script src="main\.js\?v=\d+"><\/script>/);
    });
});
