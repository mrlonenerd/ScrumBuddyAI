import { Zap, Home, Users, LayoutDashboard, Sparkles, UserPlus, LogIn, LogOut } from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";

const Header = () => {
  const { isAuthenticated, user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-50">
      <div className="container max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
        {/* Logo */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center">
            <Zap className="w-5 h-5 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Actionize</h1>
            <p className="text-xs text-muted-foreground">Turn meetings into execution instantly</p>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex items-center gap-1">
          <NavLink
            to="/"
            end
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            activeClassName="text-foreground bg-muted font-medium"
          >
            <Home className="w-4 h-4" />
            <span className="hidden sm:inline">Home</span>
          </NavLink>
          <NavLink
            to="/onboarding"
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            activeClassName="text-foreground bg-muted font-medium"
          >
            <UserPlus className="w-4 h-4" />
            <span className="hidden sm:inline">Setup</span>
          </NavLink>
          <NavLink
            to="/users"
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            activeClassName="text-foreground bg-muted font-medium"
          >
            <Users className="w-4 h-4" />
            <span className="hidden sm:inline">Users</span>
          </NavLink>
          <NavLink
            to="/dashboard"
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            activeClassName="text-foreground bg-muted font-medium"
          >
            <LayoutDashboard className="w-4 h-4" />
            <span className="hidden sm:inline">Dashboard</span>
          </NavLink>

          {/* New Journey CTA */}
          <Button asChild size="sm" className="ml-2 gap-1.5 h-8 text-xs">
            <Link to="/?journey=true">
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Journey</span>
            </Link>
          </Button>
        </nav>

        {/* Auth */}
        <div className="flex items-center gap-2">
          {isAuthenticated ? (
            <>
              <span className="text-xs text-muted-foreground hidden sm:inline">{user?.name}</span>
              <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs" onClick={() => { logout(); navigate("/"); }}>
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </Button>
            </>
          ) : (
            <Button variant="outline" size="sm" className="h-8 gap-1 text-xs" onClick={() => navigate("/login")}>
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign In</span>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;

