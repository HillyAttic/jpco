import React, { useState, useRef, useEffect } from 'react';
import { Label } from '@/components/ui/label';
import { FunnelIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Employee } from '@/services/employee.service';
import { Client } from '@/services/client.service';

export interface TaskFilterState {
  status: string;
  priority: string;
  assignedTo?: string;
  clientId?: string;
}

interface TaskFilterProps {
  filters: TaskFilterState;
  onFilterChange: (filters: TaskFilterState) => void;
  onClearFilters: () => void;
  employees?: Employee[];
  clients?: Client[];
}

const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'in-progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
];

const PRIORITY_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

/** Segmented chips — one tap instead of opening a native select */
function FilterChips({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
}) {
  return (
    <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(value === option.value ? 'all' : option.value)}
          aria-pressed={value === option.value}
          className={`min-h-[36px] rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            value === option.value
              ? 'border-blue-600 bg-blue-600 text-white'
              : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * TaskFilter Component
 * Provides status, priority, team member, and client filter dropdowns for task management
 * Validates Requirements: 2.7, 2.8
 */
export function TaskFilter({ filters, onFilterChange, onClearFilters, employees = [], clients = [] }: TaskFilterProps) {
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [isMemberDropdownOpen, setIsMemberDropdownOpen] = useState(false);
  const memberDropdownRef = useRef<HTMLDivElement>(null);
  const [clientSearchQuery, setClientSearchQuery] = useState('');
  const [isClientDropdownOpen, setIsClientDropdownOpen] = useState(false);
  const clientDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (memberDropdownRef.current && !memberDropdownRef.current.contains(event.target as Node)) {
        setIsMemberDropdownOpen(false);
      }
      if (clientDropdownRef.current && !clientDropdownRef.current.contains(event.target as Node)) {
        setIsClientDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredEmployees = employees.filter((e) =>
    e.name.toLowerCase().includes(memberSearchQuery.toLowerCase())
  );

  const filteredClients = clients
    .filter((c) => (c.clientName || '').toLowerCase().includes(clientSearchQuery.toLowerCase()))
    .slice(0, 50);

  const selectedEmployee = employees.find((e) => e.id === filters.assignedTo);
  const selectedClient = clients.find((c) => c.id === filters.clientId);

  const handleMemberSelect = (employeeId: string | undefined, employeeName?: string) => {
    onFilterChange({ ...filters, assignedTo: employeeId });
    setMemberSearchQuery(employeeName || '');
    setIsMemberDropdownOpen(false);
  };
  const handleClientSelect = (clientId: string | undefined, clientName?: string) => {
    onFilterChange({
      ...filters,
      clientId,
    });
    setClientSearchQuery(clientName || '');
    setIsClientDropdownOpen(false);
  };

  const hasActiveFilters = filters.status !== 'all' || filters.priority !== 'all' || filters.assignedTo || filters.clientId;

  return (
    <div className="bg-white dark:bg-gray-dark rounded-lg border border-gray-200 dark:border-gray-700 p-4 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <FunnelIcon className="w-5 h-5 text-gray-600 dark:text-gray-400" />
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Filters</h3>
        </div>
        
        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClearFilters}
            className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
          >
            <XMarkIcon className="w-4 h-4 mr-1" />
            Clear All
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Status Filter - Requirement 2.7 */}
        <div>
          <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Status
          </Label>
          <FilterChips
            options={STATUS_OPTIONS}
            value={filters.status}
            onChange={(status) => onFilterChange({ ...filters, status })}
            ariaLabel="Filter by status"
          />
        </div>

        {/* Priority Filter - Requirement 2.8 */}
        <div>
          <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Priority
          </Label>
          <FilterChips
            options={PRIORITY_OPTIONS}
            value={filters.priority}
            onChange={(priority) => onFilterChange({ ...filters, priority })}
            ariaLabel="Filter by priority"
          />
        </div>

        {/* Team Member Filter - Searchable */}
        <div ref={memberDropdownRef} className="relative">
          <Label htmlFor="assignedTo-filter" className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Team Member
          </Label>
          <input
            id="assignedTo-filter"
            type="text"
            value={isMemberDropdownOpen ? memberSearchQuery : selectedEmployee?.name || ''}
            onChange={(e) => {
              setMemberSearchQuery(e.target.value);
              setIsMemberDropdownOpen(true);
            }}
            onFocus={() => setIsMemberDropdownOpen(true)}
            placeholder="Search team member..."
            autoComplete="off"
            className="mt-1 w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm"
            aria-label="Search team member"
          />
          {isMemberDropdownOpen && (
            <ul className="absolute z-50 mt-1 w-full max-h-48 overflow-auto bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md shadow-lg">
              <li
                onClick={() => handleMemberSelect(undefined)}
                className={`px-3 py-2 text-sm cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 ${
                  !filters.assignedTo ? 'bg-blue-100 dark:bg-blue-900/50 font-medium' : ''
                }`}
              >
                All Team Members
              </li>
              {filteredEmployees.length === 0 ? (
                <li className="px-3 py-2 text-sm text-gray-500 dark:text-gray-400">No results</li>
              ) : (
                filteredEmployees.map((emp) => (
                  <li
                    key={emp.id}
                    onClick={() => handleMemberSelect(emp.id, emp.name)}
                    className={`px-3 py-2 text-sm cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 ${
                      filters.assignedTo === emp.id ? 'bg-blue-100 dark:bg-blue-900/50 font-medium' : ''
                    }`}
                  >
                    {emp.name}
                  </li>
                ))
              )}
            </ul>
          )}
        </div>

        {/* Client Filter - Searchable */}
        <div ref={clientDropdownRef} className="relative">
          <Label htmlFor="client-filter" className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Client
          </Label>
          <input
            id="client-filter"
            type="text"
            value={isClientDropdownOpen ? clientSearchQuery : selectedClient?.clientName || ''}
            onChange={(e) => {
              setClientSearchQuery(e.target.value);
              setIsClientDropdownOpen(true);
            }}
            onFocus={() => {
              setClientSearchQuery('');
              setIsClientDropdownOpen(true);
            }}
            placeholder="Search client..."
            autoComplete="off"
            className="mt-1 w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm"
            aria-label="Search client"
          />
          {isClientDropdownOpen && (
            <ul className="absolute z-50 mt-1 w-full max-h-48 overflow-auto bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md shadow-lg">
              <li
                onClick={() => handleClientSelect(undefined)}
                className={`px-3 py-2 text-sm cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 ${
                  !filters.clientId ? 'bg-blue-100 dark:bg-blue-900/50 font-medium' : ''
                }`}
              >
                All Clients
              </li>
              {filteredClients.length === 0 ? (
                <li className="px-3 py-2 text-sm text-gray-500 dark:text-gray-400">No results</li>
              ) : (
                filteredClients.map((client) => (
                  <li
                    key={client.id}
                    onClick={() => handleClientSelect(client.id, client.clientName)}
                    className={`px-3 py-2 text-sm cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 ${
                      filters.clientId === client.id ? 'bg-blue-100 dark:bg-blue-900/50 font-medium' : ''
                    }`}
                  >
                    {client.clientName}
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
      </div>

      {/* Active Filter Indicators */}
      {hasActiveFilters && (
        <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
          <div className="flex flex-wrap gap-2">
            {filters.status !== 'all' && (
              <span className="inline-flex items-center gap-1 px-3 py-1 bg-blue-600 dark:bg-blue-500 text-white text-xs font-medium rounded-full">
                Status: {filters.status.split('-').map(word =>
                  word.charAt(0).toUpperCase() + word.slice(1)
                ).join(' ')}
                <button
                  onClick={() => onFilterChange({ ...filters, status: 'all' })}
                  className="ml-1 hover:text-blue-200"
                  aria-label="Remove status filter"
                >
                  <XMarkIcon className="w-3 h-3" />
                </button>
              </span>
            )}

            {filters.priority !== 'all' && (
              <span className="inline-flex items-center gap-1 px-3 py-1 bg-purple-100 dark:bg-purple-900/50 text-purple-800 dark:text-purple-200 text-xs font-medium rounded-full">
                Priority: {filters.priority.charAt(0).toUpperCase() + filters.priority.slice(1)}
                <button
                  onClick={() => onFilterChange({ ...filters, priority: 'all' })}
                  className="ml-1 hover:text-purple-600 dark:hover:text-purple-300"
                  aria-label="Remove priority filter"
                >
                  <XMarkIcon className="w-3 h-3" />
                </button>
              </span>
            )}

            {filters.assignedTo && (
              <span className="inline-flex items-center gap-1 px-3 py-1 bg-green-100 dark:bg-green-900/50 text-green-800 dark:text-green-200 text-xs font-medium rounded-full">
                Team Member: {employees.find(e => e.id === filters.assignedTo)?.name || 'Unknown'}
                <button
                  onClick={() => onFilterChange({ ...filters, assignedTo: undefined })}
                  className="ml-1 hover:text-green-600 dark:hover:text-green-300"
                  aria-label="Remove team member filter"
                >
                  <XMarkIcon className="w-3 h-3" />
                </button>
              </span>
            )}

            {filters.clientId && (
              <span className="inline-flex items-center gap-1 px-3 py-1 bg-orange-100 dark:bg-orange-900/50 text-orange-800 dark:text-orange-200 text-xs font-medium rounded-full">
                Client: {clients.find(c => c.id === filters.clientId)?.clientName || 'Unknown'}
                <button
                  onClick={() => onFilterChange({ ...filters, clientId: undefined })}
                  className="ml-1 hover:text-orange-600 dark:hover:text-orange-300"
                  aria-label="Remove client filter"
                >
                  <XMarkIcon className="w-3 h-3" />
                </button>
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
