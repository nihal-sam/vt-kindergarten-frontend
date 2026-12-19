import React from 'react';
import { motion } from 'motion/react';
import OriginalAdminHub from '../../website/OriginalAdminHub';

export function AdmissionDashboardPage() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
    >
      <OriginalAdminHub />
    </motion.div>
  );
}
