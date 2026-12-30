import Link from "next/link";
import { HelpCircle } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <div className="py-16 max-w-lg mx-auto text-center space-y-4">
      <EmptyState
        icon={<HelpCircle className="w-10 h-10 text-primary" />}
        title="Page Not Found"
        description="The handcrafted page or artisan creation you are looking for doesn't exist or has moved."
      />
      <div className="flex justify-center -mt-4">
        <Link href="/">
          <Button variant="primary" size="md">
            Return to Home
          </Button>
        </Link>
      </div>
    </div>
  );
}

