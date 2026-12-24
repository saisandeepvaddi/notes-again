use std::collections::HashSet;
use std::io::{Cursor, Write};

use ::zip::CompressionMethod;
use ::zip::write::SimpleFileOptions;

pub struct ZipWriter {
    zip: ::zip::ZipWriter<Cursor<Vec<u8>>>,
    names: HashSet<String>,
}

impl Default for ZipWriter {
    fn default() -> Self {
        ZipWriter {
            zip: ::zip::ZipWriter::new(Cursor::new(vec![])),
            names: HashSet::new(),
        }
    }
}

impl ZipWriter {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add(&mut self, name: &str, data: &[u8]) -> Result<(), String> {
        if !self.names.insert(name.to_string()) {
            return Ok(());
        }
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
        self.zip
            .start_file(name, options)
            .map_err(|e| e.to_string())?;
        self.zip.write_all(data).map_err(|e| e.to_string())
    }

    pub fn finish(self) -> Result<Vec<u8>, String> {
        Ok(self.zip.finish().map_err(|e| e.to_string())?.into_inner())
    }
}
