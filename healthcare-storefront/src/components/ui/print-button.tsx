"use client";

import { Button } from "./button";

export const PrintButton = () => <Button onClick={() => window.print()} className="print:hidden">Print</Button>;
