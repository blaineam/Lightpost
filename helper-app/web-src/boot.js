// Opens the Helper's page in the person's language (helper.<language>.html, made by prepare.mjs).
import { matchLanguage } from './engine/i18n.js';

location.replace(`helper.${matchLanguage(navigator.language)}.html`);
