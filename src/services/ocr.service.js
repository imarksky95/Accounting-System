/**
 * OCR Service
 * Document verification using Tesseract.js
 * Section V - OCR/Document Check
 */

const Tesseract = require('tesseract.js');
const sharp = require('sharp');
const logger = require('../utils/logger');

class OCRService {
  /**
   * Process image and extract text using OCR
   */
  static async extractText(imagePath) {
    try {
      // Optimize image for OCR
      const processedImage = await sharp(imagePath)
        .greyscale()
        .normalize()
        .sharpen()
        .toBuffer();

      // Perform OCR
      const { data: { text, confidence } } = await Tesseract.recognize(
        processedImage,
        process.env.OCR_LANGUAGE || 'eng',
        {
          logger: (m) => logger.debug('OCR Progress:', m),
        }
      );

      logger.info('OCR completed', {
        imagePath,
        confidence: confidence.toFixed(2),
        textLength: text.length,
      });

      return {
        text,
        confidence,
        isLegible: confidence > 60, // Threshold for legibility
      };

    } catch (error) {
      logger.error('OCR extraction error:', error);
      throw new Error('Failed to extract text from document');
    }
  }

  /**
   * Verify document compliance (Section V standards)
   * - A4/Long Bond paper size
   * - No overlapping receipts
   * - Text legibility
   */
  static async verifyDocumentCompliance(imagePath) {
    try {
      // Get image metadata
      const metadata = await sharp(imagePath).metadata();

      // Check paper size (A4 = 210mm x 297mm, Long = 8.5" x 13")
      const A4_WIDTH = 2480; // pixels at 300 DPI
      const A4_HEIGHT = 3508;
      const LONG_WIDTH = 2550;
      const LONG_HEIGHT = 3900;
      const TOLERANCE = 100; // pixels

      const isA4 = 
        Math.abs(metadata.width - A4_WIDTH) < TOLERANCE &&
        Math.abs(metadata.height - A4_HEIGHT) < TOLERANCE;

      const isLong = 
        Math.abs(metadata.width - LONG_WIDTH) < TOLERANCE &&
        Math.abs(metadata.height - LONG_HEIGHT) < TOLERANCE;

      const isCorrectSize = isA4 || isLong;

      // Extract text and check legibility
      const ocrResult = await this.extractText(imagePath);

      // Check for overlapping (basic heuristic: too much text density might indicate overlap)
      const textDensity = ocrResult.text.length / (metadata.width * metadata.height);
      const hasNoOverlaps = textDensity < 0.001; // Adjust threshold as needed

      const isCompliant = 
        isCorrectSize &&
        ocrResult.isLegible &&
        hasNoOverlaps;

      return {
        isCompliant,
        details: {
          paperSize: isCorrectSize ? (isA4 ? 'A4' : 'Long Bond') : 'Non-standard',
          isLegible: ocrResult.isLegible,
          confidence: ocrResult.confidence,
          hasOverlaps: !hasNoOverlaps,
          dimensions: {
            width: metadata.width,
            height: metadata.height,
          },
        },
        extractedText: ocrResult.text,
      };

    } catch (error) {
      logger.error('Document compliance verification error:', error);
      throw error;
    }
  }

  /**
   * Extract invoice details from OCR text
   */
  static parseInvoiceData(text) {
    try {
      // Basic regex patterns for common invoice fields
      const patterns = {
        invoiceNumber: /(?:invoice|inv)[\s#:]*([A-Z0-9-]+)/i,
        date: /(?:date|dated)[\s:]*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i,
        amount: /(?:total|amount|sum)[\s:]*(?:PHP|₱)?\s*([\d,]+\.?\d*)/i,
        tin: /(?:TIN|Tax ID)[\s:]*(\d{3}-?\d{3}-?\d{3}-?\d{3})/i,
      };

      const data = {};

      for (const [key, pattern] of Object.entries(patterns)) {
        const match = text.match(pattern);
        if (match) {
          data[key] = match[1].trim();
        }
      }

      return data;

    } catch (error) {
      logger.error('Invoice parsing error:', error);
      return {};
    }
  }
}

module.exports = OCRService;
