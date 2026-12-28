// Rules made from ids, on the page while the caller shows. A constructed sheet: the page's content policy refuses a
// `<style>` element.
import { useLayoutEffect } from "react";

export function useSheetOf(rules: string): void {
	useLayoutEffect(() => {
		if (rules === "") return;
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(rules);
		document.adoptedStyleSheets.push(sheet);
		return () => {
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== sheet);
		};
	}, [rules]);
}
