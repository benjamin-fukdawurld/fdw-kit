/*
 * Script pour afficher le contenu de tous les fichiers TypeScript (.ts) dans le dossier courant.
 * Le but de ce script est de simplifier la relecture pour un agent hors de l'éditeur de code
 */

import fs from 'node:fs/promises';
import path from 'node:path';

async function printTsFiles() {
  const currentDir = process.cwd();

  try {
    // Lit tous les éléments du dossier courant
    const entries = await fs.readdir(currentDir, { withFileTypes: true });

    // Filtre pour ne garder que les fichiers (pas les dossiers) se terminant par .ts
    const tsFiles = entries.filter(
      (entry) => entry.isFile() && entry.name.endsWith('.ts'),
    );

    for (const file of tsFiles) {
      const filePath = path.join(currentDir, file.name);
      const content = await fs.readFile(filePath, 'utf-8');

      // Affiche le nom du fichier en commentaire, saute 2 lignes, puis affiche le contenu
      console.log(`// ${file.name}\n\n${content}\n`);
    }
  } catch (error) {
    console.error('Erreur lors de la lecture des fichiers :', error);
  }
}

printTsFiles();
